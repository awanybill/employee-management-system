import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { PageTitle } from '../components/Shell';
import { Badge, Loading, useConfirm } from '../components/ui';
import { formatDate } from '../format';
import type { LeaveBalance, LeaveRequest, LeaveType, Page } from '../types';

export function LeavePage() {
  const auth = useAuth();
  const confirm = useConfirm();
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
  const [loading, setLoading] = useState(true);

  function load() {
    setLoading(true);
    const jobs: Array<Promise<unknown>> = [
      api<LeaveType[]>('/api/v1/leave-types').then(setTypes),
    ];
    if (auth.can('leave.read_own')) {
      jobs.push(api<LeaveBalance[]>('/api/v1/leave-balances/me').then(setBalances));
      jobs.push(api<Page<LeaveRequest>>('/api/v1/leave-requests/me?page=1&limit=30').then(setMine));
    }
    if (auth.can('leave.read_all')) {
      jobs.push(api<Page<LeaveRequest>>('/api/v1/leave-requests?page=1&limit=50').then(setAll));
    }
    Promise.all(jobs).catch((err: unknown) => setError(errorText(err))).finally(() => setLoading(false));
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

  function review(id: number, action: 'approve' | 'reject' | 'cancel', person: string) {
    const copy = {
      approve: { title: 'Approve this request?', body: `${person}'s leave will be approved and the balance updated.`, confirmLabel: 'Approve', danger: false },
      reject: { title: 'Reject this request?', body: `${person} will see the request as rejected.`, confirmLabel: 'Reject', danger: true },
      cancel: { title: 'Cancel this request?', body: 'Only a future approved request, or your own pending request, can be cancelled.', confirmLabel: 'Cancel request', danger: true },
    }[action];
    confirm.ask({
      ...copy,
      action: async () => {
        setError('');
        setNotice('');
        try {
          await api(`/api/v1/leave-requests/${id}/${action}`, {
            method: 'POST',
            body: JSON.stringify(action === 'cancel' ? {} : { comment: '' }),
          });
          setNotice(action === 'approve' ? 'Request approved.' : action === 'reject' ? 'Request rejected.' : 'Request cancelled.');
          load();
        } catch (err) {
          setError(errorText(err));
        }
      },
    });
  }

  const queue = auth.can('leave.read_all') ? all : mine;

  return (
    <section>
      <PageTitle title="Leave" hint="Days are inclusive calendar days, including weekends. A request that crosses a year is charged to the start year." />
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      {loading && !queue ? <Loading label="Loading leave…" /> : null}
      <div className="cards">
        {balances.map((balance) => (
          <article className="card" key={balance.leaveTypeId}>
            <em>{balance.year}</em>
            <span>{balance.leaveTypeName}</span>
            <strong>{balance.remainingDays}</strong>
            <span>{balance.usedDays} used of {balance.allocatedDays}</span>
          </article>
        ))}
      </div>
      {balances.length === 0 && !loading ? <p className="muted">No leave balances were returned for your account.</p> : null}
      {auth.can('leave.create_own') ? (
        <form className="panel form" onSubmit={(event) => void apply(event)} style={{ marginBottom: 16 }}>
          <h2>Request leave</h2>
          <label>Type
            <select value={leaveTypeId} onChange={(e) => setLeaveTypeId(e.target.value)} required>
              <option value="">Choose</option>
              {types.map((type) => <option key={type.id} value={type.id}>{type.name} · {type.defaultDaysPerYear} days{type.isPaid ? ' · paid' : ''}</option>)}
            </select>
          </label>
          <div className="grid-2">
            <label>Start<input type="date" value={startDate} onChange={(e) => setStartDate(e.target.value)} required /></label>
            <label>End<input type="date" value={endDate} onChange={(e) => setEndDate(e.target.value)} required /></label>
          </div>
          <label>Reason<textarea value={reason} onChange={(e) => setReason(e.target.value)} required rows={3} /></label>
          <button className="btn" type="submit">Submit request</button>
        </form>
      ) : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Employee</th><th>Type</th><th>Dates</th><th>Days</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {queue?.items.length === 0 ? <tr><td colSpan={6}><div className="empty-state"><strong>No leave requests</strong><p className="muted">Submitted requests will appear here.</p></div></td></tr> : null}
            {queue?.items.map((row) => (
              <tr key={row.id}>
                <td>{row.firstName} {row.lastName}<div className="muted">{row.employeeNumber}</div></td>
                <td>{row.leaveTypeName}<div className="muted">{row.reason}</div></td>
                <td>{formatDate(row.startDate)} – {formatDate(row.endDate)}</td>
                <td>{row.daysCount}</td>
                <td><Badge value={row.status} />{row.reviewerComment ? <div className="muted">{row.reviewerComment}</div> : null}</td>
                <td className="actions">
                  {auth.can('leave.review') && row.status === 'pending' && row.employeeId !== auth.me?.employee.id ? (
                    <>
                      <button className="btn" type="button" onClick={() => review(row.id, 'approve', `${row.firstName} ${row.lastName}`)}>Approve</button>
                      <button className="btn danger" type="button" onClick={() => review(row.id, 'reject', `${row.firstName} ${row.lastName}`)}>Reject</button>
                    </>
                  ) : null}
                  {row.status === 'pending' && row.employeeId === auth.me?.employee.id ? (
                    <button className="btn secondary" type="button" onClick={() => review(row.id, 'cancel', 'You')}>Cancel</button>
                  ) : null}
                  {auth.can('leave.review') && row.status === 'approved' ? (
                    <button className="btn secondary" type="button" onClick={() => review(row.id, 'cancel', `${row.firstName} ${row.lastName}`)}>Cancel future</button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {confirm.dialog}
    </section>
  );
}
