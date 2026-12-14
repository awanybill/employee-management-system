import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { BarList, type BarRow } from '../components/Charts';
import { PageTitle } from '../components/Shell';
import { Badge, Loading } from '../components/ui';
import { formatDate, labelOf } from '../format';
import type { AttendanceReportRow, AttendanceRow, Dashboard, HeadcountRow, LeaveReportRow, LeaveRequest, Page } from '../types';

function sumBy(rows: Array<{ key: string; value: number }>): BarRow[] {
  const totals = new Map<string, number>();
  for (const row of rows) totals.set(row.key, (totals.get(row.key) ?? 0) + row.value);
  return [...totals.entries()].map(([label, value]) => ({ label, value }));
}

export function DashboardPage() {
  const auth = useAuth();
  const [data, setData] = useState<Dashboard | null>(null);
  const [headcount, setHeadcount] = useState<HeadcountRow[] | null>(null);
  const [attendance, setAttendance] = useState<AttendanceReportRow[] | null>(null);
  const [leave, setLeave] = useState<LeaveReportRow[] | null>(null);
  const [recentLeave, setRecentLeave] = useState<LeaveRequest[] | null>(null);
  const [recentAttendance, setRecentAttendance] = useState<AttendanceRow[] | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    api<Dashboard>('/api/v1/dashboard/summary')
      .then(async (summary) => {
        if (cancelled) return;
        setData(summary);
        const today = summary.own.date.slice(0, 10);
        const from = `${today.slice(0, 8)}01`;
        const jobs: Array<Promise<void>> = [];
        if (auth.can('reports.view')) {
          jobs.push(
            api<HeadcountRow[]>('/api/v1/reports/headcount').then((rows) => { if (!cancelled) setHeadcount(rows); }),
            api<AttendanceReportRow[]>(`/api/v1/reports/attendance?from=${from}&to=${today}`).then((rows) => { if (!cancelled) setAttendance(rows); }),
            api<LeaveReportRow[]>(`/api/v1/reports/leave?from=${from}&to=${today}`).then((rows) => { if (!cancelled) setLeave(rows); }),
          );
        }
        if (auth.can('leave.read_all')) {
          jobs.push(api<Page<LeaveRequest>>('/api/v1/leave-requests?page=1&limit=5&status=pending').then((page) => { if (!cancelled) setRecentLeave(page.items); }));
        } else if (auth.can('leave.read_own')) {
          jobs.push(api<Page<LeaveRequest>>('/api/v1/leave-requests/me?page=1&limit=5').then((page) => { if (!cancelled) setRecentLeave(page.items); }));
        }
        if (auth.can('attendance.read_own')) {
          jobs.push(api<Page<AttendanceRow>>(`/api/v1/attendance/me?page=1&limit=5&from=${from}&to=${today}`).then((page) => { if (!cancelled) setRecentAttendance(page.items); }));
        }
        await Promise.all(jobs);
      })
      .catch((err: unknown) => { if (!cancelled) setError(errorText(err)); });
    return () => { cancelled = true; };
  }, [auth]);

  const departmentBars = headcount
    ? sumBy(headcount.map((row) => ({ key: row.departmentName, value: row.total })))
    : [];
  const attendanceBars = (attendance ?? []).map((row) => ({ label: labelOf(row.status), value: row.total }));
  const leaveBars = leave ? sumBy(leave.map((row) => ({ key: row.leaveType, value: row.requests }))) : [];
  const rangeNote = data ? `${formatDate(`${data.own.date.slice(0, 8)}01`)} – ${formatDate(data.own.date)}` : '';

  return (
    <section>
      <PageTitle
        title={data ? `Good day, ${auth.me?.employee.firstName ?? ''}` : 'Dashboard'}
        hint={data ? `Figures for ${formatDate(data.own.date)} come from the API. Nothing on this page is a sample.` : 'Workforce summary'}
      />
      {error ? <p className="alert">{error}</p> : null}
      {!data && !error ? <Loading label="Loading dashboard…" /> : null}
      {data?.organization ? (
        <div className="cards">
          <article className="card"><em>Organisation</em><span>Active employees</span><strong>{data.organization.activeEmployees}</strong></article>
          <article className="card"><em>Today</em><span>Checked in</span><strong>{data.organization.checkedInToday}</strong></article>
          <article className="card"><em>Today</em><span>On leave</span><strong>{data.organization.onLeaveToday}</strong></article>
          <article className="card"><em>Queue</em><span>Pending leave</span><strong>{data.organization.pendingLeaveRequests}</strong></article>
        </div>
      ) : null}
      {data ? (
        <div className="split">
          <article className="panel">
            <header className="panel-head">
              <h2>Your day</h2>
              <p className="muted">From /dashboard/summary</p>
            </header>
            <dl className="facts">
              <div><dt>Attendance</dt><dd>{data.own.attendanceStatus ? <Badge value={data.own.attendanceStatus} /> : (data.own.checkedIn ? 'Checked in' : 'Not checked in')}</dd></div>
              <div><dt>Checked out</dt><dd>{data.own.checkedOut ? 'Yes' : 'No'}</dd></div>
              <div><dt>Your pending requests</dt><dd>{data.own.pendingLeaveRequests}</dd></div>
            </dl>
            <div className="actions" style={{ marginTop: 16 }}>
              <Link className="btn" to="/attendance">Attendance</Link>
              <Link className="btn secondary" to="/leave">Leave</Link>
            </div>
          </article>
          <BarList
            title="Your leave balances"
            note="Remaining days returned for your account."
            rows={data.own.leaveBalances.map((balance) => ({ label: balance.leaveTypeName, value: balance.remainingDays }))}
            empty="No leave balances have been returned for this year."
          />
        </div>
      ) : null}
      {auth.can('reports.view') && data ? (
        <div className="chart-grid">
          <BarList title="Workforce by department" note="Current headcount, summed across employment statuses." rows={departmentBars} empty="No headcount rows yet." />
          <BarList title="Attendance this month" note={rangeNote} rows={attendanceBars} empty="No attendance records in this range." />
          <BarList title="Leave requests this month" note={`${rangeNote}. Requests are summed by type.`} rows={leaveBars} empty="No leave requests overlap this range." />
        </div>
      ) : null}
      {data && !auth.can('reports.view') ? (
        <p className="muted">Organisation charts are hidden because this role cannot view reports.</p>
      ) : null}
      <div className="split">
        {recentLeave ? (
          <article className="panel">
            <header className="panel-head">
              <h2>{auth.can('leave.read_all') ? 'Pending leave' : 'Your leave requests'}</h2>
            </header>
            {recentLeave.length === 0 ? <p className="empty">Nothing to show.</p> : (
              <ul className="bars">
                {recentLeave.map((row) => (
                  <li key={row.id}>
                    <div className="bar-meta">
                      <span>{row.firstName} {row.lastName} · {row.leaveTypeName}</span>
                      <Badge value={row.status} />
                    </div>
                    <p className="muted">{formatDate(row.startDate)} – {formatDate(row.endDate)} · {row.daysCount} days</p>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ) : null}
        {recentAttendance ? (
          <article className="panel">
            <header className="panel-head"><h2>Your recent attendance</h2></header>
            {recentAttendance.length === 0 ? <p className="empty">No attendance in this month yet.</p> : (
              <ul className="bars">
                {recentAttendance.map((row) => (
                  <li key={row.id}>
                    <div className="bar-meta">
                      <span>{formatDate(row.attendanceDate)}</span>
                      <Badge value={row.status} />
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </article>
        ) : null}
      </div>
    </section>
  );
}
