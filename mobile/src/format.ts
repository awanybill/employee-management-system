const LABELS: Record<string, string> = {
  active: 'Active',
  on_leave: 'On leave',
  suspended: 'Suspended',
  terminated: 'Terminated',
  present: 'Present',
  late: 'Late',
  absent: 'Absent',
  half_day: 'Half day',
  pending: 'Pending',
  approved: 'Approved',
  rejected: 'Rejected',
  cancelled: 'Cancelled',
  administrator: 'Administrator',
  hr_manager: 'HR manager',
  employee: 'Employee',
};

export function labelOf(value: string | null | undefined): string {
  if (!value) return '—';
  return LABELS[value] ?? value.replaceAll('_', ' ');
}

export function formatDate(value: string | null | undefined): string {
  if (!value) return '—';
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(value);
  if (!match) return value;
  const date = new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])));
  return date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
}

export function formatDateTime(value: string | null | undefined): string {
  if (!value) return '—';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return value;
  return parsed.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
}

export function formatMoney(value: number | string | null | undefined): string {
  if (value === null || value === undefined || value === '') return '—';
  const amount = typeof value === 'number' ? value : Number(value);
  if (Number.isNaN(amount)) return String(value);
  return new Intl.NumberFormat('en-GB', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount);
}

export function statusColor(value: string): { bg: string; fg: string } {
  if (['approved', 'present', 'active'].includes(value)) return { bg: '#dcfce7', fg: '#166534' };
  if (['rejected', 'terminated', 'late', 'absent', 'suspended'].includes(value)) return { bg: '#fee2e2', fg: '#991b1b' };
  if (['pending', 'half_day'].includes(value)) return { bg: '#fef3c7', fg: '#92400e' };
  if (['on_leave', 'cancelled'].includes(value)) return { bg: '#e0e7ff', fg: '#3730a3' };
  return { bg: '#e8eef4', fg: '#243246' };
}
