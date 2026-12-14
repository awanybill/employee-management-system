import { useEffect, useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { BarList } from '../components/Charts';
import { PageTitle } from '../components/Shell';
import { Badge, Loading, useConfirm } from '../components/ui';
import { formatMoney, labelOf } from '../format';
import type { Account, AttendanceReportRow, Employee, HeadcountRow, LeaveReportRow, Page, RoleName, RoleRecord } from '../types';

export function UsersPage() {
  const auth = useAuth();
  const confirm = useConfirm();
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
    await api(`/api/v1/users/${id}`, { method: 'PATCH', body: JSON.stringify(body) });
    setNotice('Account updated.');
    load();
  }

  function changeRole(account: Account, role: RoleName) {
    if (role === account.role) return;
    confirm.ask({
      title: `Change ${account.firstName} to ${labelOf(role)}?`,
      body: 'Only an administrator can assign HR manager or administrator. The last active administrator cannot be demoted.',
      confirmLabel: 'Change role',
      action: async () => {
        try { await patch(account.id, { role }); } catch (err) { setError(errorText(err)); }
      },
    });
  }

  function toggleActive(account: Account) {
    confirm.ask({
      title: account.isActive ? `Deactivate ${account.email}?` : `Activate ${account.email}?`,
      body: 'The last active administrator cannot be deactivated.',
      confirmLabel: account.isActive ? 'Deactivate' : 'Activate',
      danger: account.isActive,
      action: async () => {
        try { await patch(account.id, { isActive: !account.isActive }); } catch (err) { setError(errorText(err)); }
      },
    });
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
      <PageTitle title="Accounts" hint="Roles control permissions. A job title does not." />
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      {!data ? <Loading label="Loading accounts…" /> : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Person</th><th>Email</th><th>Role</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {data?.items.length === 0 ? <tr><td colSpan={5}><div className="empty-state"><strong>No accounts</strong></div></td></tr> : null}
            {data?.items.map((account) => (
              <tr key={account.id}>
                <td>{account.firstName} {account.lastName}<div className="muted">{account.employeeNumber}</div></td>
                <td>{account.email}{account.mustChangePassword ? <div className="muted">Password change required</div> : null}</td>
                <td>
                  {auth.can('users.update_role') ? (
                    <select value={account.role} onChange={(e) => changeRole(account, e.target.value as RoleName)} aria-label={`Role for ${account.email}`}>
                      <option value="employee">Employee</option>
                      <option value="hr_manager">HR manager</option>
                      <option value="administrator">Administrator</option>
                    </select>
                  ) : <Badge value={account.role} />}
                </td>
                <td><Badge value={account.isActive ? 'active' : 'inactive'} /></td>
                <td className="actions">
                  {auth.can('users.update_role') ? (
                    <button className="btn secondary" type="button" onClick={() => toggleActive(account)}>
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
          <p className="muted">Returned by /roles. This is the live permission set, not a diagram.</p>
          {roles.map((role) => (
            <p key={role.id}><strong>{labelOf(role.name)}</strong> — {role.description}<br /><span className="muted">{role.permissions.join(', ')}</span></p>
          ))}
        </div>
      ) : null}
      {confirm.dialog}
    </section>
  );
}

export function ReportsPage() {
  const [from, setFrom] = useState(new Date().toISOString().slice(0, 8) + '01');
  const [to, setTo] = useState(new Date().toISOString().slice(0, 10));
  const [headcount, setHeadcount] = useState<HeadcountRow[] | null>(null);
  const [attendance, setAttendance] = useState<AttendanceReportRow[] | null>(null);
  const [leave, setLeave] = useState<LeaveReportRow[] | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  async function load(event?: FormEvent) {
    event?.preventDefault();
    setError('');
    if (to < from) {
      setError('The end date must be on or after the start date.');
      return;
    }
    setLoading(true);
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
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => { void load(); }, []);

  const departmentTotals = new Map<string, number>();
  for (const row of headcount ?? []) departmentTotals.set(row.departmentName, (departmentTotals.get(row.departmentName) ?? 0) + Number(row.total));

  return (
    <section>
      <PageTitle title="Reports" hint="Headcount is current. Attendance and leave use the date range you choose." />
      {error ? <p className="alert">{error}</p> : null}
      <form className="toolbar" onSubmit={(event) => void load(event)}>
        <label>From<input type="date" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
        <label>To<input type="date" value={to} onChange={(e) => setTo(e.target.value)} required /></label>
        <button className="btn" type="submit">Run reports</button>
      </form>
      {loading && !headcount ? <Loading label="Running reports…" /> : null}
      <div className="chart-grid">
        <BarList title="Headcount by department" note="Summed from the headcount report." rows={[...departmentTotals.entries()].map(([label, value]) => ({ label, value }))} empty="No employees yet." />
        <BarList title="Attendance statuses" rows={(attendance ?? []).map((row) => ({ label: labelOf(row.status), value: row.total }))} empty="No attendance in this range." />
        <BarList title="Leave days by type" note="Days are summed across statuses in the selected range." rows={(() => {
          const totals = new Map<string, number>();
          for (const row of leave ?? []) totals.set(row.leaveType, (totals.get(row.leaveType) ?? 0) + Number(row.days));
          return [...totals.entries()].map(([label, value]) => ({ label, value }));
        })()} empty="No leave overlapping this range." />
      </div>
      <h2 className="section-title">Headcount detail</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Department</th><th>Status</th><th>People</th></tr></thead>
          <tbody>
            {headcount?.length === 0 ? <tr><td colSpan={3} className="empty">No employees yet.</td></tr> : null}
            {headcount?.map((row) => <tr key={`${row.departmentName}-${row.employmentStatus}`}><td>{row.departmentName}</td><td><Badge value={row.employmentStatus} /></td><td>{row.total}</td></tr>)}
          </tbody>
        </table>
      </div>
      <h2 className="section-title">Attendance detail</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Status</th><th>Records</th></tr></thead>
          <tbody>
            {attendance?.length === 0 ? <tr><td colSpan={2} className="empty">No attendance in this range.</td></tr> : null}
            {attendance?.map((row) => <tr key={row.status}><td><Badge value={row.status} /></td><td>{row.total}</td></tr>)}
          </tbody>
        </table>
      </div>
      <h2 className="section-title">Leave detail</h2>
      <div className="table-wrap">
        <table>
          <thead><tr><th>Type</th><th>Status</th><th>Requests</th><th>Days</th></tr></thead>
          <tbody>
            {leave?.length === 0 ? <tr><td colSpan={4} className="empty">No leave overlapping this range.</td></tr> : null}
            {leave?.map((row) => <tr key={`${row.leaveType}-${row.status}`}><td>{row.leaveType}</td><td><Badge value={row.status} /></td><td>{row.requests}</td><td>{row.days}</td></tr>)}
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
  const [busy, setBusy] = useState(false);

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
    setBusy(true);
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
      setNotice('Contact details saved.');
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  const initials = employee ? `${employee.firstName.slice(0, 1)}${employee.lastName.slice(0, 1)}` : '';

  return (
    <section>
      <PageTitle title="My profile" hint={auth.me ? `${auth.me.user.email} · ${labelOf(auth.me.user.role)}` : ''}>
        <Link className="btn secondary" to="/change-password">Change password</Link>
      </PageTitle>
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      {!employee && !error ? <Loading label="Loading profile…" /> : null}
      {employee ? (
        <form className="panel form" onSubmit={(event) => void save(event)}>
          <div className="profile-hero">
            <div className="avatar" aria-hidden="true">{initials}</div>
            <div>
              <strong>{employee.firstName} {employee.lastName}</strong>
              <div className="muted">{employee.employeeNumber}</div>
            </div>
          </div>
          <dl className="facts">
            <div><dt>Department</dt><dd>{employee.department.name}</dd></div>
            <div><dt>Position</dt><dd>{employee.position.title}</dd></div>
            <div><dt>Status</dt><dd><Badge value={employee.employmentStatus} /></dd></div>
            <div><dt>Salary</dt><dd>{formatMoney(employee.salary)}</dd></div>
          </dl>
          <label>Phone<input value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
          <label>Personal email<input type="email" value={personalEmail} onChange={(e) => setPersonalEmail(e.target.value)} /></label>
          <label>Address<textarea value={address} onChange={(e) => setAddress(e.target.value)} rows={3} /></label>
          <button className="btn" type="submit" disabled={busy}>{busy ? 'Saving…' : 'Save contact details'}</button>
        </form>
      ) : null}
    </section>
  );
}
