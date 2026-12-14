import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { PageTitle } from '../components/Shell';
import type { AttendanceRow, Page } from '../types';

export function AttendancePage() {
  const auth = useAuth();
  const [mine, setMine] = useState<Page<AttendanceRow> | null>(null);
  const [all, setAll] = useState<Page<AttendanceRow> | null>(null);
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [notes, setNotes] = useState('');
  const [status, setStatus] = useState('present');
  const [recordId, setRecordId] = useState('');

  function query() {
    const params = new URLSearchParams({ page: '1', limit: '30' });
    if (from) params.set('from', from);
    if (to) params.set('to', to);
    return params.toString();
  }

  function load() {
    if (auth.can('attendance.read_own')) {
      api<Page<AttendanceRow>>(`/api/v1/attendance/me?${query()}`).then(setMine).catch((err: unknown) => setError(errorText(err)));
    }
    if (auth.can('attendance.read_all')) {
      api<Page<AttendanceRow>>(`/api/v1/attendance?${query()}`).then(setAll).catch((err: unknown) => setError(errorText(err)));
    }
  }

  useEffect(() => { load(); }, [auth.me]);

  async function act(path: string) {
    setError('');
    setNotice('');
    try {
      await api(path, { method: 'POST' });
      setNotice('Attendance updated.');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function correct(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await api(`/api/v1/attendance/${recordId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status, notes: notes.trim() || null }),
      });
      setNotice('Record corrected.');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  const rows = auth.can('attendance.read_all') ? all : mine;

  return (
    <section>
      <PageTitle title="Attendance" hint="Check-in is once per day. Approved leave blocks check-in. Late is decided by the server." />
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      {auth.can('attendance.check_in_own') ? (
        <div className="toolbar">
          <button className="btn" type="button" onClick={() => void act('/api/v1/attendance/check-in')}>Check in</button>
          <button className="btn secondary" type="button" onClick={() => void act('/api/v1/attendance/check-out')}>Check out</button>
        </div>
      ) : null}
      <form className="toolbar" onSubmit={(event) => { event.preventDefault(); load(); }}>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} aria-label="From" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} aria-label="To" />
        <button className="btn secondary" type="submit">Filter</button>
      </form>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Date</th><th>Employee</th><th>In</th><th>Out</th><th>Status</th></tr></thead>
          <tbody>
            {rows?.items.length === 0 ? <tr><td colSpan={5} className="empty">No attendance in this range.</td></tr> : null}
            {rows?.items.map((row) => (
              <tr key={row.id}>
                <td>{row.attendanceDate}</td>
                <td>{row.firstName} {row.lastName}</td>
                <td>{row.checkInAt ?? '—'}</td>
                <td>{row.checkOutAt ?? '—'}</td>
                <td><span className={`badge ${row.status}`}>{row.status}</span></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {auth.can('attendance.correct') ? (
        <form className="panel form" style={{ marginTop: 16 }} onSubmit={(event) => void correct(event)}>
          <h2>Correct a record</h2>
          <div className="grid-2">
            <label>Record id<input value={recordId} onChange={(e) => setRecordId(e.target.value)} required inputMode="numeric" /></label>
            <label>Status
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                {['present', 'late', 'absent', 'on_leave', 'half_day'].map((item) => <option key={item}>{item}</option>)}
              </select>
            </label>
          </div>
          <label>Notes<input value={notes} onChange={(e) => setNotes(e.target.value)} /></label>
          <button className="btn" type="submit">Save correction</button>
        </form>
      ) : null}
    </section>
  );
}
