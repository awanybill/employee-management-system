import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { PageTitle } from '../components/Shell';
import type { LeaveBalance, LeaveRequest, LeaveType, Page } from '../types';

export function LeavePage() {
  const auth = useAuth();
  const [types, setTypes] = useState<LeaveType[]>([]);
  const [balances, setBalances] = useState<LeaveBalance[]>([]);
  const [mine, setMine] = useState<Page<LeaveRequest> | null>(null);
  const [all, setAll] = useState<Page<LeaveRequest> | null>(null);
  const [leaveTypeId, setLeaveTypeId] = useState('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [reason, setReason] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function load() {
    api<LeaveType[]>('/api/v1/leave-types').then(setTypes).catch((err: unknown) => setError(errorText(err)));
    if (auth.can('leave.read_own')) {
      api<LeaveBalance[]>('/api/v1/leave-balances/me').then(setBalances).catch((err: unknown) => setError(errorText(err)));
      api<Page<LeaveRequest>>('/api/v1/leave-requests/me?page=1&limit=30').then(setMine).catch((err: unknown) => setError(errorText(err)));
    }
    if (auth.can('leave.read_all')) {
      api<Page<LeaveRequest>>('/api/v1/leave-requests?page=1&limit=50').then(setAll).catch((err: unknown) => setError(errorText(err)));
    }
  }

  useEffect(() => { load(); }, [auth.me]);

  async function apply(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (endDate < startDate) {
      setError('The end date must be on or after the start date.');
      return;
    }
    try {
      await api('/api/v1/leave-requests', {
        method: 'POST',
        body: JSON.stringify({ leaveTypeId: Number(leaveTypeId), startDate, endDate, reason: reason.trim() }),
      });
      setNotice('Leave request submitted. Weekends count as leave days.');
      setReason('');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function review(id: number, action: 'approve' | 'reject' | 'cancel') {
    setError('');
    setNotice('');
    try {
      await api(`/api/v1/leave-requests/${id}/${action}`, {
        method: 'POST',
        body: JSON.stringify(action === 'cancel' ? {} : { comment: '' }),
      });
      setNotice(`Request ${action}d.`);
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  const queue = auth.can('leave.read_all') ? all : mine;

  return (
    <section>
      <PageTitle title="Leave" hint="Days are inclusive calendar days, including weekends. A request that crosses a year is charged to the start year." />
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      <div className="cards">
        {balances.map((balance) => (
          <article className="card" key={balance.leaveTypeId}>
            <span>{balance.leaveTypeName}</span>
            <strong>{balance.remainingDays}</strong>
            <span>{balance.usedDays} used of {balance.allocatedDays}</span>
          </article>
        ))}
      </div>
      {auth.can('leave.create_own') ? (
        <form className="panel form" onSubmit={(event) => void apply(event)} style={{ marginBottom: 16 }}>
          <h2>Request leave</h2>
          <label>Type
            <select value={leaveTypeId} onChange={(e) => setLeaveTypeId(e.target.value)} required>
              <option value="">Choose</option>
              {types.map((type) => <option key={type.id} value={type.id}>{type.name} ({type.defaultDaysPerYear} days)</option>)}
            </select>
          </label>
          <div className="grid-2">
            <label>Start<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required /></label>
            <label>End<input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required /></label>
          </div>
          <label>Reason<textarea value={reason} onChange={(e) => setReason(e.target.value)} required rows={3} /></label>
          <button className="btn" type="submit">Submit</button>
        </form>
      ) : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Days</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {queue?.items.length === 0 ? <tr><td colSpan={6} className="empty">No leave requests.</td></tr> : null}
            {queue?.items.map((row) => (
              <tr key={row.id}>
                <td>{row.firstName} {row.lastName}</td>
                <td>{row.leaveTypeName}<br /><span className="muted">{row.reason}</span></td>
                <td>{row.startDate} → {row.endDate}</td>
                <td>{row.daysCount}</td>
                <td><span className={`badge ${row.status}`}>{row.status}</span>{row.reviewerComment ? <div className="muted">{row.reviewerComment}</div> : null}</td>
                <td className="actions">
                  {auth.can('leave.review') && row.status === 'pending' && row.employeeId !== auth.me?.employee.id ? (
                    <>
                      <button className="btn" type="button" onClick={() => void review(row.id, 'approve')}>Approve</button>
                      <button className="btn danger" type="button" onClick={() => void review(row.id, 'reject')}>Reject</button>
                    </>
                  ) : null}
                  {row.status === 'pending' && row.employeeId === auth.me?.employee.id ? (
                    <button className="btn secondary" type="button" onClick={() => void review(row.id, 'cancel')}>Cancel</button>
                  ) : null}
                  {auth.can('leave.review') && row.status === 'approved' ? (
                    <button className="btn secondary" type="button" onClick={() => void review(row.id, 'cancel')}>Cancel future</button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
