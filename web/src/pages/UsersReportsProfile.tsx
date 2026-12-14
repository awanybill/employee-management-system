import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { PageTitle } from '../components/Shell';
import type { Account, AttendanceReportRow, Employee, HeadcountRow, LeaveReportRow, Page, RoleName, RoleRecord } from '../types';

export function UsersPage() {
  const auth = useAuth();
  const [data, setData] = useState<Page<Account> | null>(null);
  const [roles, setRoles] = useState<RoleRecord[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  function load() {
    api<Page<Account>>('/api/v1/users?page=1&limit=50').then(setData).catch((err: unknown) => setError(errorText(err)));
    if (auth.can('roles.read')) {
      api<RoleRecord[]>('/api/v1/roles').then(setRoles).catch((err: unknown) => setError(errorText(err)));
    }
  }

  useEffect(() => { load(); }, [auth.me]);

  async function patch(id: number, body: { role?: RoleName; isActive?: boolean }) {
    setError('');
    setNotice('');
    try {
      await api(`/api/v1/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
      setNotice('Account updated.');
      load();
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function invite(id: number) {
    setError('');
    try {
      const result = await api<{ emailSent: boolean; invitationPending: boolean }>(`/api/v1/users/${id}/invite`, { method: 'POST' });
      setNotice(result.emailSent ? 'Invitation sent.' : 'Invitation kept, but the email was not delivered.');
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section>
      <PageTitle title="Users and roles" hint="Only an administrator can change roles. The last active administrator cannot be removed." />
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Person</th><th>Email</th><th>Role</th><th>Active</th><th></th></tr></thead>
          <tbody>
            {data?.items.map((account) => (
              <tr key={account.id}>
                <td>{account.firstName} {account.lastName}<br /><span className="muted">{account.employeeNumber}</span></td>
                <td>{account.email}{account.mustChangePassword ? <div className="muted">Password change required</div> : null}</td>
                <td>
                  {auth.can('users.update_role') ? (
                    <select value={account.role} onChange={(e) => void patch(account.id, { role: e.target.value as RoleName })} aria-label={`Role for ${account.email}`}>
                      <option value="employee">employee</option>
                      <option value="hr_manager">hr manager</option>
                      <option value="administrator">administrator</option>
                    </select>
                  ) : account.role}
                </td>
                <td>{account.isActive ? 'yes' : 'no'}</td>
                <td className="actions">
                  {auth.can('users.update_role') ? (
                    <button className="btn secondary" type="button" onClick={() => void patch(account.id, { isActive: !account.isActive })}>
                      {account.isActive ? 'Deactivate' : 'Activate'}
                    </button>
                  ) : null}
                  {auth.can('users.invite') && account.mustChangePassword ? (
                    <button className="btn" type="button" onClick={() => void invite(account.id)}>Resend invite</button>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {roles.length > 0 ? (
        <div className="panel" style={{ marginTop: 16 }}>
          <h2>Permission map</h2>
          {roles.map((role) => (
            <p key={role.id}><strong>{role.name}</strong> — {role.description}<br /><span className="muted">{role.permissions.join(', ')}</span></p>
          ))}
        </div>
      ) : null}
    </section>
  );
}

export function ReportsPage() {
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 8) + '01');
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [headcount, setHeadcount] = useState<HeadcountRow[]>([]);
  const [attendance, setAttendance] = useState<AttendanceReportRow[]>([]);
  const [leave, setLeave] = useState<LeaveReportRow[]>([]);
  const [error, setError] = useState('');

  async function load(event?: FormEvent) {
    event?.preventDefault();
    setError('');
    if (to < from) {
      setError('The end date must be on or after the start date.');
      return;
    }
    try {
      const [people, days, requests] = await Promise.all([
        api<HeadcountRow[]>('/api/v1/reports/headcount'),
        api<AttendanceReportRow[]>(`/api/v1/reports/attendance?from=${from}&to=${to}`),
        api<LeaveReportRow[]>(`/api/v1/reports/leave?from=${from}&to=${to}`),
      ]);
      setHeadcount(people);
      setAttendance(days);
      setLeave(requests);
    } catch (err) {
      setError(errorText(err));
    }
  }

  useEffect(() => { void load(); }, []);

  return (
    <section>
      <PageTitle title="Reports" hint="Headcount is current. Attendance and leave use the date range." />
      {error ? <p className="alert">{error}</p> : null}
      <form className="toolbar" onSubmit={(event) => void load(event)}>
        <input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required aria-label="From" />
        <input type="date" value={to} onChange={(e) => setTo(e.target.value)} required aria-label="To" />
        <button className="btn" type="submit">Run</button>
      </form>
      <h2>Headcount</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Department</th><th>Status</th><th>People</th></tr></thead>
          <tbody>
            {headcount.length === 0 ? <tr><td colSpan={3} className="empty">No employees yet.</td></tr> : null}
            {headcount.map((row) => <tr key={`${row.departmentName}-${row.employmentStatus}`}><td>{row.departmentName}</td><td>{row.employmentStatus}</td><td>{row.total}</td></tr>)}
          </tbody>
        </table>
      </div>
      <h2>Attendance</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Status</th><th>Records</th></tr></thead>
          <tbody>
            {attendance.length === 0 ? <tr><td colSpan={2} className="empty">No attendance in this range.</td></tr> : null}
            {attendance.map((row) => <tr key={row.status}><td>{row.status}</td><td>{row.total}</td></tr>)}
          </tbody>
        </table>
      </div>
      <h2>Leave</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Type</th><th>Status</th><th>Requests</th><th>Days</th></tr></thead>
          <tbody>
            {leave.length === 0 ? <tr><td colSpan={4} className="empty">No leave overlapping this range.</td></tr> : null}
            {leave.map((row) => <tr key={`${row.leaveType}-${row.status}`}><td>{row.leaveType}</td><td>{row.status}</td><td>{row.requests}</td><td>{row.days}</td></tr>)}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function ProfilePage() {
  const auth = useAuth();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [phone, setPhone] = useState('');
  const [personalEmail, setPersonalEmail] = useState('');
  const [address, setAddress] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    api<Employee>('/api/v1/employees/me').then((row) => {
      setEmployee(row);
      setPhone(row.phone ?? '');
      setPersonalEmail(row.personalEmail ?? '');
      setAddress(row.address ?? '');
    }).catch((err: unknown) => setError(errorText(err)));
  }, []);

  async function save(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      const updated = await api<Employee>('/api/v1/employees/me', {
        method: 'PATCH',
        body: JSON.stringify({
          phone: phone.trim() || null,
          personalEmail: personalEmail.trim() || null,
          address: address.trim() || null,
        }),
      });
      setEmployee(updated);
      setNotice('Profile updated.');
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section>
      <PageTitle title="My profile" hint={auth.me ? `${auth.me.user.email} · ${auth.me.user.role.replace('_', ' ')}` : ''}>
        <Link className="btn secondary" to="/change-password">Change password</Link>
      </PageTitle>
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      {employee ? (
        <form className="panel form" onSubmit={(event) => void save(event)}>
          <p>{employee.employeeNumber} · {employee.firstName} {employee.lastName}</p>
          <p>{employee.department.name} · {employee.position.title}</p>
          <p>Salary: {employee.salary ?? '—'}</p>
          <label>Phone<input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
          <label>Personal email<input type="email" value={personalEmail} onChange={(e) => setPersonalEmail(e.target.value)} /></label>
          <label>Address<textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={3} /></label>
          <button className="btn" type="submit">Save contact details</button>
        </form>
      ) : null}
    </section>
  );
}
