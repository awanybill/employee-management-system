import { useEffect, useState } from 'react';
import { api, errorText } from '../api';
import { PageTitle } from '../components/Shell';
import type { Dashboard } from '../types';

export function DashboardPage() {
  const [data, setData] = useState<Dashboard | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    api<Dashboard>('/api/v1/dashboard/summary')
      .then(setData)
      .catch((err: unknown) => setError(errorText(err)));
  }, []);

  return (
    <section>
      <PageTitle title="Dashboard" hint={data ? `Today ${data.own.date}` : 'Workforce summary'} />
      {error ? <p className="alert">{error}</p> : null}
      {!data && !error ? <p>Loading…</p> : null}
      {data?.organization ? (
        <div className="cards">
          <article className="card"><span>Active employees</span><strong>{data.organization.activeEmployees}</strong></article>
          <article className="card"><span>Checked in today</span><strong>{data.organization.checkedInToday}</strong></article>
          <article className="card"><span>On leave today</span><strong>{data.organization.onLeaveToday}</strong></article>
          <article className="card"><span>Pending leave</span><strong>{data.organization.pendingLeaveRequests}</strong></article>
        </div>
      ) : null}
      {data ? (
        <div className="panel">
          <h2>Your day</h2>
          <p>Attendance: {data.own.attendanceStatus ?? (data.own.checkedIn ? 'recorded' : 'not checked in')}</p>
          <p>Checked out: {data.own.checkedOut ? 'yes' : 'no'}</p>
          <p>Your pending leave requests: {data.own.pendingLeaveRequests}</p>
          {data.own.leaveBalances.length === 0 ? <p className="muted">No leave balances yet.</p> : (
            <ul>
              {data.own.leaveBalances.map((balance) => (
                <li key={balance.leaveTypeId}>
                  {balance.leaveTypeName}: {balance.remainingDays} of {balance.allocatedDays} days left
                </li>
              ))}
            </ul>
          )}
        </div>
      ) : null}
    </section>
  );
}
