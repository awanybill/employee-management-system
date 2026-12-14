export const ROLE_NAMES = ['administrator', 'hr_manager', 'employee'] as const;
export type RoleName = (typeof ROLE_NAMES)[number];

export const ROLES: { name: RoleName; description: string }[] = [
  { name: 'administrator', description: 'Full access, including account roles and the last-admin safeguard.' },
  { name: 'hr_manager', description: 'Manages employees, departments, attendance, leave, and reports.' },
  { name: 'employee', description: 'Self-service access to profile, attendance, and leave.' },
];

export const PERMISSIONS: { code: string; description: string }[] = [
  { code: 'users.read', description: 'List and view login accounts' },
  { code: 'users.update_role', description: 'Change an account role or active flag' },
  { code: 'users.invite', description: 'Send or resend account invitation emails' },
  { code: 'roles.read', description: 'View roles and their permissions' },
  { code: 'employees.create', description: 'Create employee profiles and employee-level logins' },
  { code: 'employees.read', description: 'View the employee directory' },
  { code: 'employees.read_sensitive', description: 'View salary and private contact details' },
  { code: 'employees.update', description: 'Update HR fields on an employee profile' },
  { code: 'employees.update_own', description: 'Update own phone, address, and personal email' },
  { code: 'departments.read', description: 'View departments' },
  { code: 'departments.manage', description: 'Create and update departments' },
  { code: 'positions.read', description: 'View job titles' },
  { code: 'positions.manage', description: 'Create and update job titles' },
  { code: 'attendance.check_in_own', description: 'Check in and check out for yourself' },
  { code: 'attendance.read_own', description: 'View your own attendance' },
  { code: 'attendance.read_all', description: 'View attendance for the organisation' },
  { code: 'attendance.correct', description: 'Correct an attendance record' },
  { code: 'leave.create_own', description: 'Submit a leave request' },
  { code: 'leave.read_own', description: 'View your own leave' },
  { code: 'leave.cancel_own', description: 'Cancel your own pending leave' },
  { code: 'leave.read_all', description: 'View all leave requests' },
  { code: 'leave.review', description: 'Approve or reject leave requests' },
  { code: 'dashboard.organization', description: 'View organisation dashboard totals' },
  { code: 'dashboard.own', description: 'View your own dashboard' },
  { code: 'reports.view', description: 'View organisation reports' },
];

const ALL_CODES = PERMISSIONS.map((permission) => permission.code);

export const ROLE_PERMISSIONS: Record<RoleName, string[]> = {
  administrator: ALL_CODES,
  hr_manager: [
    'employees.create',
    'employees.read',
    'employees.read_sensitive',
    'employees.update',
    'employees.update_own',
    'departments.read',
    'departments.manage',
    'positions.read',
    'positions.manage',
    'attendance.check_in_own',
    'attendance.read_own',
    'attendance.read_all',
    'attendance.correct',
    'leave.create_own',
    'leave.read_own',
    'leave.cancel_own',
    'leave.read_all',
    'leave.review',
    'dashboard.organization',
    'dashboard.own',
    'reports.view',
  ],
  employee: [
    'employees.read',
    'employees.update_own',
    'departments.read',
    'positions.read',
    'attendance.check_in_own',
    'attendance.read_own',
    'leave.create_own',
    'leave.read_own',
    'leave.cancel_own',
    'dashboard.own',
  ],
};

export const LEAVE_TYPES = [
  { name: 'Annual Leave', code: 'ANNUAL', defaultDays: 21, isPaid: true },
  { name: 'Sick Leave', code: 'SICK', defaultDays: 10, isPaid: true },
  { name: 'Unpaid Leave', code: 'UNPAID', defaultDays: 365, isPaid: false },
] as const;

export function isRoleName(value: string): value is RoleName {
  return (ROLE_NAMES as readonly string[]).includes(value);
}
