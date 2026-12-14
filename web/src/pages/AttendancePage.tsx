import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { PageTitle } from '../components/Shell';
import { Badge, Loading, useConfirm } from '../components/ui';
import { formatDate, formatDateTime, labelOf } from '../format';
import type { AttendanceRow, Page } from '../types';

export function AttendancePage() {
  const auth = useAuth();
  const confirm = useConfirm();
  const [mine, setMine] = useState<Page<AttendanceRow> | null>(null);
  const [all, setAll] = useState<Page<AttendanceRow> | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('present');
  const [recordId, setRecordId] = useState('');
  const [loading, setLoading] = useState(true);

  function query() {
    const params = new URLSearchParams({ page: '1', limit: '30' });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params.toString();
  }

  function load() {
    setLoading(true);
    const jobs: Array<Promise<unknown>> = [];
    if (auth.can('attendance.read_own')) {
      jobs.push(api<Page<AttendanceRow>>(`/api/v1/attendance/me?${query()}`).then(setMine));
    }
    if (auth.can('attendance.read_all')) {
      jobs.push(api<Page<AttendanceRow>>(`/api/v1/attendance?${query()}`).then(setAll));
    }
    Promise.all(jobs).catch((err: unknown) => setError(errorText(err))).finally(() => setLoading(false));
  }

  useEffect(() => { load(); }, [auth.me]);

  async function act(path: string) {
    setError('');
    setNotice('');
    try {
      await api(path, { method: 'POST' });
      setNotice(path.endsWith('check-in') ? 'Checked in. The server decided whether the day is late.' : 'Checked out.');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function correct() {
    setError('');
    await api(`/api/v1/attendance/${recordId}`, {
      method: 'PATCH',
      body: JSON.stringify({ status, notes: notes.trim() || null }),
    });
    setNotice('Record corrected.');
    load();
  }

  function onCorrect(event: FormEvent) {
    event.preventDefault();
    confirm.ask({
      title: 'Correct this attendance record?',
      body: `Record ${recordId} will be saved as ${labelOf(status)}.`,
      confirmLabel: 'Save correction',
      action: async () => {
        try {
          await correct();
        } catch (err) {
          setError(errorText(err));
        }
      },
    });
  }

  const rows = auth.can('attendance.read_all') ? all : mine;

  return (
    <section>
      <PageTitle title="Attendance" hint="One record per person per day. Approved leave blocks check-in. Late is calculated by the server." />
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      {auth.can('attendance.check_in_own') ? (
        <div className="toolbar">
          <button className="btn" type="button" onClick={() => void act('/api/v1/attendance/check-in')}>Check in</button>
          <button className="btn secondary" type="button" onClick={() => void act('/api/v1/attendance/check-out')}>Check out</button>
        </div>
      ) : null}
      <form className="toolbar" onSubmit={(event) => { event.preventDefault(); load(); }}>
        <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></label>
        <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} /></label>
        <button className="btn secondary" type="submit">Apply range</button>
      </form>
      {loading && !rows ? <Loading label="Loading attendance…" /> : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Employee</th><th>In</th><th>Out</th><th>Status</th></tr></thead>
          <tbody>
            {rows?.items.length === 0 ? <tr><td colSpan={5}><div className="empty-state"><strong>No attendance in this range</strong><p className="muted">Widen the dates or check in for today.</p></div></td></tr> : null}
            {rows?.items.map((row) => (
              <tr
                key={row.id}
                className={auth.can('attendance.correct') ? `clickable${recordId === String(row.id) ? ' selected' : ''}` : undefined}
                onClick={() => {
                  if (!auth.can('attendance.correct')) return;
                  setRecordId(String(row.id));
                  setStatus(row.status);
                  setNotes(row.notes ?? '');
                }}
              >
                <td>{formatDate(row.attendanceDate)}</td>
                <td>{row.firstName} {row.lastName}<div className="muted">{row.employeeNumber}</div></td>
                <td>{formatDateTime(row.checkInAt)}</td>
                <td>{formatDateTime(row.checkOutAt)}</td>
                <td><Badge value={row.status} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {auth.can('attendance.correct') ? (
        <form className="panel form" style={{ marginTop: 16 }} onSubmit={onCorrect}>
          <h2>Correct a record</h2>
          <p className="muted">Select a row to fill the record id, then confirm the change.</p>
          <div className="grid-2">
            <label>Record id<input value={recordId} onChange={(e) => setRecordId(e.target.value)} required inputMode="numeric" /></label>
            <label>Status
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {['present', 'late', 'absent', 'on_leave', 'half_day'].map((item) => <option key={item} value={item}>{labelOf(item)}</option>)}
              </select>
            </label>
          </div>
          <label>Notes<input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
          <button className="btn" type="submit">Review correction</button>
        </form>
      ) : null}
      {confirm.dialog}
    </section>
  );
}
