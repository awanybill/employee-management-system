import { randomBytes } from 'node:crypto';
import bcrypt from 'bcrypt';
import type { RoleName } from '../constants/access.js';
import { withTransaction } from '../db/pool.js';
import { safeLimit } from '../db/sql.js';
import { writeAudit } from '../repositories/auditRepository.js';
import { bumpTokenVersion, insertResetToken, insertUser, revokeAllRefreshTokens, roleIdByName } from '../repositories/authRepository.js';
import {
  deactivateUserForEmployee,
  findEmployee,
  insertEmployee,
  listEmployees,
  reportsToChain,
  shapeEmployee,
  updateEmployeeFields,
  updateEmployeeNumber,
  type EmployeeRow,
} from '../repositories/employeeRepository.js';
import { departmentIsActive, positionIsActive } from '../repositories/orgRepository.js';
import type { AppDeps, AuthContext, RequestMeta } from '../types/deps.js';
import { badRequest, conflict, conflictFromDuplicate, forbidden, notFound } from '../utils/httpError.js';
import { hashToken, newSecretToken } from '../utils/tokens.js';
import { assertNotLastAdministrator } from './userService.js';

type CreateInput = {
  firstName: string;
  lastName: string;
  gender?: string | null;
  dateOfBirth?: string | null;
  phone?: string | null;
  personalEmail?: string | null;
  address?: string | null;
  hireDate: string;
  salary?: number | null;
  departmentId: number;
  positionId: number;
  reportsTo?: number | null;
  account?: { email: string; role: RoleName };
};

function visible(row: EmployeeRow, actor: AuthContext) {
  return shapeEmployee(row, {
    employeeId: actor.employeeId,
    canSensitive: actor.permissions.has('employees.read_sensitive'),
  });
}

async function assertOrg(departmentId: number, positionId: number, reportsTo: number | null): Promise<void> {
  if (!(await departmentIsActive(departmentId))) throw badRequest('Choose an active department.');
  if (!(await positionIsActive(positionId))) throw badRequest('Choose an active position.');
  if (reportsTo !== null) {
    const manager = await findEmployee(reportsTo);
    if (!manager || manager.employmentStatus === 'terminated') throw badRequest('The selected manager does not exist.');
  }
}

export async function getEmployees(
  actor: AuthContext,
  query: { page: number; limit: number; search?: string; departmentId?: number; status?: string },
) {
  const page = safeLimit(query.page, query.limit);
  const result = await listEmployees({
    search: query.search,
    departmentId: query.departmentId,
    status: query.status,
    limitSql: page.sql,
  });
  return {
    items: result.rows.map((row) => visible(row, actor)),
    page: page.page,
    limit: page.limit,
    total: result.total,
  };
}

export async function getEmployee(actor: AuthContext, id: number) {
  const row = await findEmployee(id);
  if (!row) throw notFound('Employee not found.');
  return visible(row, actor);
}

export async function createEmployee(deps: AppDeps, actor: AuthContext, input: CreateInput, meta: RequestMeta) {
  if (input.account && actor.role !== 'administrator' && input.account.role !== 'employee') {
    throw forbidden('HR managers can only create employee-level login accounts.');
  }
  const reportsTo = input.reportsTo ?? null;
  await assertOrg(input.departmentId, input.positionId, reportsTo);
  const roleId = input.account ? await roleIdByName(input.account.role) : null;
  if (input.account && !roleId) throw notFound('Role not found.');

  let employeeId = 0;
  let userId: number | null = null;
  let inviteToken: string | null = null;
  try {
    await withTransaction(async (connection) => {
      employeeId = await insertEmployee(connection, {
        employeeNumber: `TMP-${randomBytes(6).toString('hex')}`,
        firstName: input.firstName,
        lastName: input.lastName,
        gender: input.gender ?? null,
        dateOfBirth: input.dateOfBirth ?? null,
        phone: input.phone ?? null,
        personalEmail: input.personalEmail ?? null,
        address: input.address ?? null,
        hireDate: input.hireDate,
        salary: input.salary ?? null,
        departmentId: input.departmentId,
        positionId: input.positionId,
        reportsTo,
      });
      await updateEmployeeNumber(connection, employeeId, `EMP-${String(employeeId).padStart(4, '0')}`);
      if (input.account && roleId) {
        const passwordHash = await bcrypt.hash(newSecretToken(), deps.env.BCRYPT_SALT_ROUNDS);
        userId = await insertUser(connection, {
          employeeId,
          email: input.account.email,
          passwordHash,
          roleId,
          createdBy: actor.userId,
        });
        inviteToken = newSecretToken();
        await insertResetToken(connection, {
          userId,
          tokenHash: hashToken(inviteToken),
          purpose: 'account_invite',
          expiresAt: new Date(deps.now().getTime() + 24 * 60 * 60 * 1000),
          ip: meta.ip,
        });
      }
      await writeAudit(connection, {
        userId: actor.userId,
        action: 'employee.created',
        entityType: 'employee',
        entityId: employeeId,
        newValues: { employeeId, accountCreated: Boolean(input.account) },
        ipAddress: meta.ip,
      });
    });
  } catch (error) {
    conflictFromDuplicate(error, 'Could not create the employee.');
  }

  let emailSent = false;
  if (inviteToken && input.account) {
    try {
      await deps.mailer.send({
        to: input.account.email,
        subject: 'Set your EMS password',
        text: [
          'An administrator created an Employee Management System account for you.',
          'This link can be used once and expires in 24 hours.',
          `${deps.env.WEB_APP_URL}/accept-invite?token=${encodeURIComponent(inviteToken)}`,
          `Token: ${inviteToken}`,
          'You can paste the same token into the mobile app.',
        ].join('\n'),
      });
      emailSent = true;
    } catch (error) {
      console.error(`Invitation email failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  }

  const employee = await findEmployee(employeeId);
  if (!employee) throw notFound('Employee not found.');
  return {
    employee: visible(employee, actor),
    ...(input.account ? { emailSent, invitationPending: true } : {}),
  };
}

const columnMap = {
  firstName: 'first_name',
  lastName: 'last_name',
  gender: 'gender',
  dateOfBirth: 'date_of_birth',
  phone: 'phone',
  personalEmail: 'personal_email',
  address: 'address',
  hireDate: 'hire_date',
  employmentStatus: 'employment_status',
  salary: 'salary',
  departmentId: 'department_id',
  positionId: 'position_id',
  reportsTo: 'reports_to',
} as const;

export async function updateEmployee(
  actor: AuthContext,
  id: number,
  input: Partial<CreateInput> & { employmentStatus?: string },
  meta: RequestMeta,
  now: Date,
) {
  const current = await findEmployee(id);
  if (!current) throw notFound('Employee not found.');
  if (actor.role !== 'administrator' && current.roleName === 'administrator') {
    throw forbidden('Only an administrator can edit an administrator profile.');
  }
  const departmentId = input.departmentId ?? current.departmentId;
  const positionId = input.positionId ?? current.positionId;
  const reportsTo = input.reportsTo === undefined ? current.reportsTo : input.reportsTo;
  if (reportsTo === id) throw badRequest('An employee cannot report to themselves.');
  if (input.departmentId !== undefined && !(await departmentIsActive(departmentId))) throw badRequest('Choose an active department.');
  if (input.positionId !== undefined && !(await positionIsActive(positionId))) throw badRequest('Choose an active position.');
  if (input.reportsTo !== undefined && reportsTo !== null) {
    const manager = await findEmployee(reportsTo);
    if (!manager || manager.employmentStatus === 'terminated') throw badRequest('The selected manager does not exist.');
    const chain = await reportsToChain(reportsTo);
    if (chain.includes(id)) throw conflict('That reporting line would create a loop.');
  }
  const nextStatus = input.employmentStatus ?? current.employmentStatus;
  if ((nextStatus === 'terminated' || nextStatus === 'suspended') && current.userId) {
    await assertNotLastAdministrator(current.userId);
  }

  const fields: Record<string, string | number | null> = {};
  for (const [key, column] of Object.entries(columnMap)) {
    if (key in input) fields[column] = (input as Record<string, string | number | null | undefined>)[key] ?? null;
  }

  try {
    await withTransaction(async (connection) => {
      await updateEmployeeFields(connection, id, fields);
      if ((nextStatus === 'terminated' || nextStatus === 'suspended') && current.userId) {
        await deactivateUserForEmployee(connection, id);
        await revokeAllRefreshTokens(connection, current.userId, now);
        await bumpTokenVersion(connection, current.userId);
      }
      await writeAudit(connection, {
        userId: actor.userId,
        action: 'employee.updated',
        entityType: 'employee',
        entityId: id,
        oldValues: { employmentStatus: current.employmentStatus, salary: current.salary, departmentId: current.departmentId },
        newValues: input,
        ipAddress: meta.ip,
      });
    });
  } catch (error) {
    conflictFromDuplicate(error, 'Could not update the employee.');
  }
  return getEmployee(actor, id);
}

export async function updateOwnEmployee(
  actor: AuthContext,
  input: { phone?: string | null; personalEmail?: string | null; address?: string | null },
  meta: RequestMeta,
) {
  const fields: Record<string, string | number | null> = {};
  if (input.phone !== undefined) fields.phone = input.phone;
  if (input.personalEmail !== undefined) fields.personal_email = input.personalEmail;
  if (input.address !== undefined) fields.address = input.address;
  try {
    await withTransaction(async (connection) => {
      await updateEmployeeFields(connection, actor.employeeId, fields);
      await writeAudit(connection, {
        userId: actor.userId,
        action: 'employee.updated_own',
        entityType: 'employee',
        entityId: actor.employeeId,
        newValues: input,
        ipAddress: meta.ip,
      });
    });
  } catch (error) {
    conflictFromDuplicate(error, 'Could not update your profile.');
  }
  return getEmployee(actor, actor.employeeId);
}
