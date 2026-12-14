export type RoleName = 'administrator' | 'hr_manager' | 'employee';

export type SessionUser = {
  id: number;
  email: string;
  role: RoleName;
  employeeId: number;
};

export type Me = {
  user: {
    id: number;
    email: string;
    role: RoleName;
    mustChangePassword: boolean;
    isActive: boolean;
  };
  employee: {
    id: number;
    firstName: string;
    lastName: string;
    employmentStatus: string;
  };
  permissions: string[];
};

export type LoginResult = {
  accessToken: string;
  expiresIn: string;
  mustChangePassword: boolean;
  user: SessionUser;
};

export type Page<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
};

export type Employee = {
  id: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  hireDate: string;
  employmentStatus: string;
  department: { id: number; name: string };
  position: { id: number; title: string };
  gender?: string | null;
  dateOfBirth?: string | null;
  phone?: string | null;
  personalEmail?: string | null;
  address?: string | null;
  salary?: number | null;
  reportsTo?: number | null;
  account?: { id: number; email: string | null; role: string | null } | null;
};

export type Department = {
  id: number;
  name: string;
  code: string;
  description: string | null;
  isActive: boolean;
  manager: { id: number; firstName: string; lastName: string } | null;
};

export type Position = {
  id: number;
  title: string;
  description: string | null;
  isActive: boolean;
};

export type AttendanceRow = {
  id: number;
  employeeId: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  attendanceDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: string;
  notes: string | null;
};

export type LeaveType = {
  id: number;
  name: string;
  code: string;
  defaultDaysPerYear: number;
  isPaid: boolean;
};

export type LeaveBalance = {
  leaveTypeId: number;
  leaveTypeName: string;
  code: string;
  year: number;
  allocatedDays: number;
  usedDays: number;
  remainingDays: number;
};

export type LeaveRequest = {
  id: number;
  employeeId: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
  leaveTypeId: number;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: string;
  reviewerComment: string | null;
};

export type Account = {
  id: number;
  email: string;
  role: RoleName;
  isActive: boolean;
  mustChangePassword: boolean;
  employeeId: number;
  employeeNumber: string;
  firstName: string;
  lastName: string;
};

export type RoleRecord = {
  id: number;
  name: string;
  description: string;
  permissions: string[];
};

export type Dashboard = {
  own: {
    date: string;
    checkedIn: boolean;
    checkedOut: boolean;
    attendanceStatus: string | null;
    pendingLeaveRequests: number;
    leaveBalances: LeaveBalance[];
  };
  organization?: {
    activeEmployees: number;
    pendingLeaveRequests: number;
    checkedInToday: number;
    onLeaveToday: number;
  };
};

export type HeadcountRow = { departmentName: string; employmentStatus: string; total: number };
export type AttendanceReportRow = { status: string; total: number };
export type LeaveReportRow = { leaveType: string; status: string; requests: number; days: number };
