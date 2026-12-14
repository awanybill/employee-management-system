import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { PageTitle } from '../components/Shell';
import { Badge, Loading, useConfirm } from '../components/ui';
import { formatDate, formatMoney, labelOf } from '../format';
import type { Department, Employee, Page, Position } from '../types';

export function EmployeesPage() {
  const auth = useAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [departmentId, setDepartmentId] = useState('');
  const [status, setStatus] = useState('');
  const [departments, setDepartments] = useState<Department[]>([]);
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<Employee> | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    api<Department[]>('/api/v1/departments').then(setDepartments).catch(() => undefined);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (query) params.set('search', query);
    if (departmentId) params.set('departmentId', departmentId);
    if (status) params.set('status', status);
    setLoading(true);
    api<Page<Employee>>(`/api/v1/employees?${params.toString()}`)
      .then(setData)
      .catch((err: unknown) => setError(errorText(err)))
      .finally(() => setLoading(false));
  }, [page, query, departmentId, status]);

  return (
    <section>
      <PageTitle title="Employees" hint="Search matches name and staff number. Filters are sent to the API.">
        {auth.can('employees.create') ? <Link className="btn" to="/employees/new">Add employee</Link> : null}
      </PageTitle>
      <form className="toolbar" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(search.trim()); }}>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or staff number" aria-label="Search employees" />
        <select aria-label="Department" value={departmentId} onChange={(e) => { setPage(1); setDepartmentId(e.target.value); }}>
          <option value="">All departments</option>
          {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
        </select>
        <select aria-label="Employment status" value={status} onChange={(e) => { setPage(1); setStatus(e.target.value); }}>
          <option value="">All statuses</option>
          <option value="active">Active</option>
          <option value="on_leave">On leave</option>
          <option value="suspended">Suspended</option>
          <option value="terminated">Terminated</option>
        </select>
        <button className="btn" type="submit">Search</button>
      </form>
      {error ? <p className="alert">{error}</p> : null}
      {loading && !data ? <Loading label="Loading directory…" /> : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Staff no.</th><th>Name</th><th>Department</th><th>Position</th><th>Status</th><th>Hired</th></tr>
          </thead>
          <tbody>
            {data?.items.length === 0 ? <tr><td colSpan={6}><div className="empty-state"><strong>No matching people</strong><p className="muted">Try another name, department, or status.</p></div></td></tr> : null}
            {data?.items.map((employee) => (
              <tr key={employee.id}>
                <td>{employee.employeeNumber}</td>
                <td><Link to={`/employees/${employee.id}`}>{employee.firstName} {employee.lastName}</Link></td>
                <td>{employee.department.name}</td>
                <td>{employee.position.title}</td>
                <td><Badge value={employee.employmentStatus} /></td>
                <td>{formatDate(employee.hireDate)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data ? (
        <div className="pager">
          <button className="btn secondary" type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
          <span className="muted">Page {data.page} of {Math.max(1, Math.ceil(data.total / data.limit))} · {data.total} people</span>
          <button className="btn secondary" type="button" disabled={page * data.limit >= data.total} onClick={() => setPage((value) => value + 1)}>Next</button>
        </div>
      ) : null}
    </section>
  );
}

export function EmployeeDetailPage() {
  const { id } = useParams();
  const location = useLocation();
  const auth = useAuth();
  const [employee, setEmployee] = useState<Employee | null>(null);
  const [error, setError] = useState('');
  const notice = (location.state as { notice?: string } | null)?.notice;
  const sensitive = employee?.salary !== undefined || employee?.phone !== undefined;

  useEffect(() => {
    api<Employee>(`/api/v1/employees/${id}`)
      .then(setEmployee)
      .catch((err: unknown) => setError(errorText(err)));
  }, [id]);

  const initials = employee ? `${employee.firstName.slice(0, 1)}${employee.lastName.slice(0, 1)}` : '';

  return (
    <section>
      <PageTitle title={employee ? `${employee.firstName} ${employee.lastName}` : 'Employee'} hint={employee ? employee.position.title : 'Profile'}>
        {auth.can('employees.update') && employee ? <Link className="btn" to={`/employees/${employee.id}/edit`}>Edit profile</Link> : null}
      </PageTitle>
      {notice ? <p className="ok">{notice}</p> : null}
      {error ? <p className="alert">{error}</p> : null}
      {!employee && !error ? <Loading label="Loading profile…" /> : null}
      {employee ? (
        <div className="panel">
          <div className="profile-hero">
            <div className="avatar" aria-hidden="true">{initials}</div>
            <div>
              <strong>{employee.employeeNumber}</strong>
              <div><Badge value={employee.employmentStatus} /></div>
            </div>
          </div>
          <dl className="facts">
            <div><dt>Department</dt><dd>{employee.department.name}</dd></div>
            <div><dt>Position</dt><dd>{employee.position.title}</dd></div>
            <div><dt>Hired</dt><dd>{formatDate(employee.hireDate)}</dd></div>
            {sensitive ? (
              <>
                <div><dt>Phone</dt><dd>{employee.phone || '—'}</dd></div>
                <div><dt>Personal email</dt><dd>{employee.personalEmail || '—'}</dd></div>
                <div><dt>Address</dt><dd>{employee.address || '—'}</dd></div>
                <div><dt>Salary</dt><dd>{formatMoney(employee.salary)}</dd></div>
                <div><dt>Login</dt><dd>{employee.account ? `${employee.account.email} (${labelOf(employee.account.role ?? '')})` : 'No account'}</dd></div>
              </>
            ) : null}
          </dl>
          {!sensitive ? <p className="muted" style={{ marginTop: 14 }}>Private contact details and salary are hidden from colleagues.</p> : null}
        </div>
      ) : null}
    </section>
  );
}

const emptyForm = {
  firstName: '',
  lastName: '',
  hireDate: '',
  departmentId: '',
  positionId: '',
  salary: '',
  phone: '',
  personalEmail: '',
  address: '',
  employmentStatus: 'active',
  accountEmail: '',
  role: 'employee',
  createAccount: false,
};

export function EmployeeFormPage() {
  const { id } = useParams();
  const editing = Boolean(id);
  const auth = useAuth();
  const navigate = useNavigate();
  const confirm = useConfirm();
  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([
      api<Department[]>('/api/v1/departments'),
      api<Position[]>('/api/v1/positions'),
    ]).then(([departmentRows, positionRows]) => {
      setDepartments(departmentRows);
      setPositions(positionRows);
    }).catch((err: unknown) => setError(errorText(err)));
  }, []);

  useEffect(() => {
    if (!id) return;
    api<Employee>(`/api/v1/employees/${id}`).then((employee) => {
      setForm({
        ...emptyForm,
        firstName: employee.firstName,
        lastName: employee.lastName,
        hireDate: employee.hireDate.slice(0, 10),
        departmentId: String(employee.department.id),
        positionId: String(employee.position.id),
        salary: employee.salary === undefined || employee.salary === null ? '' : String(employee.salary),
        phone: employee.phone ?? '',
        personalEmail: employee.personalEmail ?? '',
        address: employee.address ?? '',
        employmentStatus: employee.employmentStatus,
      });
    }).catch((err: unknown) => setError(errorText(err)));
  }, [id]);

  function set<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
  }

  async function save() {
    setError('');
    if (!form.firstName.trim() || !form.lastName.trim() || !form.hireDate || !form.departmentId || !form.positionId) {
      setError('Name, hire date, department, and position are required.');
      return;
    }
    const salary = form.salary.trim() === '' ? null : Number(form.salary);
    if (salary !== null && Number.isNaN(salary)) {
      setError('Salary must be a number.');
      return;
    }
    setBusy(true);
    try {
      if (editing) {
        await api(`/api/v1/employees/${id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            firstName: form.firstName.trim(),
            lastName: form.lastName.trim(),
            hireDate: form.hireDate,
            departmentId: Number(form.departmentId),
            positionId: Number(form.positionId),
            salary,
            phone: form.phone.trim() || null,
            personalEmail: form.personalEmail.trim() || null,
            address: form.address.trim() || null,
            employmentStatus: form.employmentStatus,
          }),
        });
        navigate(`/employees/${id}`);
        return;
      }
      const body: Record<string, unknown> = {
        firstName: form.firstName.trim(),
        lastName: form.lastName.trim(),
        hireDate: form.hireDate,
        departmentId: Number(form.departmentId),
        positionId: Number(form.positionId),
        salary,
        phone: form.phone.trim() || null,
        personalEmail: form.personalEmail.trim() || null,
        address: form.address.trim() || null,
      };
      if (form.createAccount) body.account = { email: form.accountEmail.trim(), role: form.role };
      const created = await api<{ employee: Employee; emailSent?: boolean; invitationPending?: boolean }>('/api/v1/employees', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (created.invitationPending) {
        navigate(`/employees/${created.employee.id}`, {
          state: {
            notice: created.emailSent
              ? 'Account created and the invitation email was sent.'
              : 'Account saved. The invitation email was not delivered. An administrator can resend it from Accounts.',
          },
        });
        return;
      }
      navigate(`/employees/${created.employee.id}`);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (editing && form.employmentStatus === 'terminated') {
      confirm.ask({
        title: 'Terminate this employee?',
        body: 'The last active administrator cannot be terminated. This status is saved only if the API accepts it.',
        confirmLabel: 'Terminate',
        danger: true,
        action: save,
      });
      return;
    }
    void save();
  }

  const roles = auth.me?.user.role === 'administrator'
    ? ['employee', 'hr_manager', 'administrator']
    : ['employee'];

  return (
    <section>
      <PageTitle title={editing ? 'Edit employee' : 'New employee'} hint={editing ? 'Status changes are confirmed before they are sent.' : 'An invitation is stored before any email is sent.'} />
      {error ? <p className="alert">{error}</p> : null}
      <form className="panel form" onSubmit={onSubmit}>
        <div className="grid-2">
          <label>First name<input value={form.firstName} onChange={(e) => set('firstName', e.target.value)} required /></label>
          <label>Last name<input value={form.lastName} onChange={(e) => set('lastName', e.target.value)} required /></label>
          <label>Hire date<input type="date" value={form.hireDate} onChange={(e) => set('hireDate', e.target.value)} required /></label>
          <label>Status
            <select value={form.employmentStatus} onChange={(e) => set('employmentStatus', e.target.value)} disabled={!editing}>
              <option value="active">Active</option>
              <option value="on_leave">On leave</option>
              <option value="suspended">Suspended</option>
              <option value="terminated">Terminated</option>
            </select>
          </label>
          <label>Department
            <select value={form.departmentId} onChange={(e) => set('departmentId', e.target.value)} required>
              <option value="">Choose</option>
              {departments.map((department) => <option key={department.id} value={department.id}>{department.name}</option>)}
            </select>
          </label>
          <label>Position
            <select value={form.positionId} onChange={(e) => set('positionId', e.target.value)} required>
              <option value="">Choose</option>
              {positions.map((position) => <option key={position.id} value={position.id}>{position.title}</option>)}
            </select>
          </label>
          <label>Phone<input value={form.phone} onChange={(e) => set('phone', e.target.value)} /></label>
          <label>Personal email<input type="email" value={form.personalEmail} onChange={(e) => set('personalEmail', e.target.value)} /></label>
          <label>Salary<input inputMode="decimal" value={form.salary} onChange={(e) => set('salary', e.target.value)} /></label>
        </div>
        <label>Address<textarea value={form.address} onChange={(e) => set('address', e.target.value)} rows={2} /></label>
        {!editing ? (
          <>
            <label className="inline"><input type="checkbox" checked={form.createAccount} onChange={(e) => set('createAccount', e.target.checked)} /> Create a login and send an invitation</label>
            {form.createAccount ? (
              <div className="grid-2">
                <label>Login email<input type="email" value={form.accountEmail} onChange={(e) => set('accountEmail', e.target.value)} required /></label>
                <label>Role
                  <select value={form.role} onChange={(e) => set('role', e.target.value)}>
                    {roles.map((role) => <option key={role} value={role}>{labelOf(role)}</option>)}
                  </select>
                </label>
              </div>
            ) : null}
          </>
        ) : null}
        <div className="actions">
          <button className="btn" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save'}</button>
          <Link className="btn secondary" to={editing ? `/employees/${id}` : '/employees'}>Cancel</Link>
        </div>
      </form>
      {confirm.dialog}
    </section>
  );
}
