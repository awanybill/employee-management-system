import { z } from 'zod';

const email = z
  .string()
  .trim()
  .email()
  .max(255)
  .transform((value) => value.toLowerCase());

const dateOnly = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use a YYYY-MM-DD date.');

export const idParams = z.object({
  id: z.string().regex(/^\d+$/).transform(Number),
});

export const loginBody = z
  .object({
    email,
    password: z.string().min(1).max(72),
  })
  .strict();

export const forgotBody = z.object({ email }).strict();

export const resetBody = z
  .object({
    token: z.string().trim().min(20).max(200),
    newPassword: z.string().min(8).max(72),
  })
  .strict();

export const changePasswordBody = z
  .object({
    currentPassword: z.string().min(1).max(72),
    newPassword: z.string().min(8).max(72),
  })
  .strict();

export const refreshBody = z
  .object({
    refreshToken: z.string().min(20).max(200).optional(),
  })
  .strict();

export const pageQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  search: z.string().trim().min(1).max(100).optional(),
});

export const userPatchBody = z
  .object({
    role: z.enum(['administrator', 'hr_manager', 'employee']).optional(),
    isActive: z.boolean().optional(),
  })
  .strict()
  .refine((value) => value.role !== undefined || value.isActive !== undefined, {
    message: 'Provide a role or an active flag.',
  });

const personalEmail = z.union([z.string().trim().email().max(255), z.null()]).optional();

export const employeeCreateBody = z
  .object({
    firstName: z.string().trim().min(1).max(80),
    lastName: z.string().trim().min(1).max(80),
    gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).nullable().optional(),
    dateOfBirth: dateOnly.nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
    personalEmail,
    address: z.string().trim().max(255).nullable().optional(),
    hireDate: dateOnly,
    salary: z.number().min(0).max(9_999_999_999.99).nullable().optional(),
    departmentId: z.number().int().positive(),
    positionId: z.number().int().positive(),
    reportsTo: z.number().int().positive().nullable().optional(),
    account: z
      .object({
        email,
        role: z.enum(['administrator', 'hr_manager', 'employee']).default('employee'),
      })
      .optional(),
  })
  .strict();

export const employeePatchBody = z
  .object({
    firstName: z.string().trim().min(1).max(80).optional(),
    lastName: z.string().trim().min(1).max(80).optional(),
    gender: z.enum(['male', 'female', 'other', 'prefer_not_to_say']).nullable().optional(),
    dateOfBirth: dateOnly.nullable().optional(),
    phone: z.string().trim().max(20).nullable().optional(),
    personalEmail,
    address: z.string().trim().max(255).nullable().optional(),
    hireDate: dateOnly.optional(),
    employmentStatus: z.enum(['active', 'on_leave', 'suspended', 'terminated']).optional(),
    salary: z.number().min(0).max(9_999_999_999.99).nullable().optional(),
    departmentId: z.number().int().positive().optional(),
    positionId: z.number().int().positive().optional(),
    reportsTo: z.number().int().positive().nullable().optional(),
  })
  .strict();

export const ownEmployeePatchBody = z
  .object({
    phone: z.string().trim().max(20).nullable().optional(),
    personalEmail,
    address: z.string().trim().max(255).nullable().optional(),
  })
  .strict();

export const employeeQuery = pageQuery.extend({
  departmentId: z.coerce.number().int().positive().optional(),
  status: z.enum(['active', 'on_leave', 'suspended', 'terminated']).optional(),
});

export const departmentBody = z
  .object({
    name: z.string().trim().min(1).max(100),
    code: z.string().trim().min(1).max(20),
    description: z.string().trim().max(255).nullable().optional(),
  })
  .strict();

export const departmentPatchBody = departmentBody.partial().extend({
  isActive: z.boolean().optional(),
});

export const managerBody = z
  .object({
    employeeId: z.number().int().positive().nullable(),
  })
  .strict();

export const positionBody = z
  .object({
    title: z.string().trim().min(1).max(100),
    description: z.string().trim().max(255).nullable().optional(),
  })
  .strict();

export const positionPatchBody = positionBody.partial().extend({
  isActive: z.boolean().optional(),
});

export const includeInactiveQuery = z.object({
  includeInactive: z.enum(['true', 'false']).optional(),
});

export const attendanceQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  employeeId: z.coerce.number().int().positive().optional(),
  departmentId: z.coerce.number().int().positive().optional(),
  from: dateOnly.optional(),
  to: dateOnly.optional(),
});

export const attendancePatchBody = z
  .object({
    checkInAt: z.string().datetime().nullable().optional(),
    checkOutAt: z.string().datetime().nullable().optional(),
    status: z.enum(['present', 'late', 'absent', 'on_leave', 'half_day']).optional(),
    notes: z.string().trim().max(255).nullable().optional(),
  })
  .strict();

export const leaveCreateBody = z
  .object({
    leaveTypeId: z.number().int().positive(),
    startDate: dateOnly,
    endDate: dateOnly,
    reason: z.string().trim().min(1).max(500),
  })
  .strict();

export const leaveQuery = z.object({
  page: z.coerce.number().int().positive().default(1),
  limit: z.coerce.number().int().positive().max(100).default(20),
  status: z.enum(['pending', 'approved', 'rejected', 'cancelled']).optional(),
  employeeId: z.coerce.number().int().positive().optional(),
});

export const reviewBody = z
  .object({
    comment: z.string().trim().max(500).optional(),
  })
  .strict();

export const balanceQuery = z.object({
  employeeId: z.coerce.number().int().positive(),
  year: z.coerce.number().int().min(2000).max(2100).optional(),
});

export const rangeQuery = z
  .object({
    from: dateOnly,
    to: dateOnly,
  })
  .refine((value) => value.to >= value.from, { message: 'to must be on or after from.' });
