export type Me = {
  user: {
    id: number;
    email: string;
    role: string;
    mustChangePassword: boolean;
    isActive: boolean;
  };
  employee: { id: number; firstName: string; lastName: string; employmentStatus: string };
  permissions: string[];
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
  phone?: string | null;
  personalEmail?: string | null;
  address?: string | null;
  salary?: number | null;
};

export type LeaveBalance = {
  leaveTypeId: number;
  leaveTypeName: string;
  allocatedDays: number;
  usedDays: number;
  remainingDays: number;
};

export type LeaveType = { id: number; name: string; defaultDaysPerYear: number };

export type LeaveRequest = {
  id: number;
  leaveTypeName: string;
  startDate: string;
  endDate: string;
  daysCount: number;
  reason: string;
  status: string;
  reviewerComment: string | null;
  employeeId: number;
};

export type AttendanceRow = {
  id: number;
  attendanceDate: string;
  checkInAt: string | null;
  checkOutAt: string | null;
  status: string;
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

export type Page<T> = { items: T[]; total: number };
