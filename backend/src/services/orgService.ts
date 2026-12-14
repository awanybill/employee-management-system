import { writeAudit } from '../repositories/auditRepository.js';
import { findEmployee } from '../repositories/employeeRepository.js';
import {
  findDepartment,
  findPosition,
  insertDepartment,
  insertPosition,
  listDepartments,
  listPositions,
  updateDepartment,
  updatePosition,
} from '../repositories/orgRepository.js';
import { getPool } from '../db/pool.js';
import type { AuthContext, RequestMeta } from '../types/deps.js';
import { badRequest, conflictFromDuplicate, notFound } from '../utils/httpError.js';

export async function getDepartments(includeInactive: boolean) {
  return listDepartments(includeInactive);
}

export async function createDepartment(
  actor: AuthContext,
  input: { name: string; code: string; description?: string | null },
  meta: RequestMeta,
) {
  try {
    const id = await insertDepartment({
      name: input.name,
      code: input.code.toUpperCase(),
      description: input.description ?? null,
    });
    await writeAudit(getPool(), {
      userId: actor.userId,
      action: 'department.created',
      entityType: 'department',
      entityId: id,
      newValues: { name: input.name, code: input.code.toUpperCase() },
      ipAddress: meta.ip,
    });
    const department = await findDepartment(id);
    if (!department) throw notFound('Department not found.');
    return department;
  } catch (error) {
    conflictFromDuplicate(error, 'Could not create the department.');
  }
}

export async function patchDepartment(
  actor: AuthContext,
  id: number,
  input: { name?: string; code?: string; description?: string | null; isActive?: boolean },
  meta: RequestMeta,
) {
  const current = await findDepartment(id);
  if (!current) throw notFound('Department not found.');
  try {
    await updateDepartment(id, {
      ...input,
      code: input.code?.toUpperCase(),
    });
  } catch (error) {
    conflictFromDuplicate(error, 'Could not update the department.');
  }
  await writeAudit(getPool(), {
    userId: actor.userId,
    action: 'department.updated',
    entityType: 'department',
    entityId: id,
    oldValues: { name: current.name, isActive: current.isActive },
    newValues: input,
    ipAddress: meta.ip,
  });
  const updated = await findDepartment(id);
  if (!updated) throw notFound('Department not found.');
  return updated;
}

export async function setDepartmentManager(actor: AuthContext, departmentId: number, employeeId: number | null, meta: RequestMeta) {
  const department = await findDepartment(departmentId);
  if (!department) throw notFound('Department not found.');
  if (employeeId !== null) {
    const employee = await findEmployee(employeeId);
    if (!employee) throw notFound('Employee not found.');
    if (employee.departmentId !== departmentId) throw badRequest('The manager must belong to this department.');
    if (employee.employmentStatus === 'terminated') throw badRequest('A terminated employee cannot manage a department.');
  }
  await updateDepartment(departmentId, { managerEmployeeId: employeeId });
  await writeAudit(getPool(), {
    userId: actor.userId,
    action: 'department.manager_updated',
    entityType: 'department',
    entityId: departmentId,
    newValues: { managerEmployeeId: employeeId },
    ipAddress: meta.ip,
  });
  const updated = await findDepartment(departmentId);
  if (!updated) throw notFound('Department not found.');
  return updated;
}

export async function getPositions(includeInactive: boolean) {
  return listPositions(includeInactive);
}

export async function createPosition(actor: AuthContext, input: { title: string; description?: string | null }, meta: RequestMeta) {
  try {
    const id = await insertPosition({ title: input.title, description: input.description ?? null });
    await writeAudit(getPool(), {
      userId: actor.userId,
      action: 'position.created',
      entityType: 'position',
      entityId: id,
      newValues: { title: input.title },
      ipAddress: meta.ip,
    });
    const position = await findPosition(id);
    if (!position) throw notFound('Position not found.');
    return position;
  } catch (error) {
    conflictFromDuplicate(error, 'Could not create the position.');
  }
}

export async function patchPosition(
  actor: AuthContext,
  id: number,
  input: { title?: string; description?: string | null; isActive?: boolean },
  meta: RequestMeta,
) {
  const current = await findPosition(id);
  if (!current) throw notFound('Position not found.');
  try {
    await updatePosition(id, input);
  } catch (error) {
    conflictFromDuplicate(error, 'Could not update the position.');
  }
  await writeAudit(getPool(), {
    userId: actor.userId,
    action: 'position.updated',
    entityType: 'position',
    entityId: id,
    oldValues: { title: current.title },
    newValues: input,
    ipAddress: meta.ip,
  });
  const updated = await findPosition(id);
  if (!updated) throw notFound('Position not found.');
  return updated;
}
