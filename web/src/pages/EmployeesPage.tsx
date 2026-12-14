import { useEffect, useState, type FormEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { PageTitle } from '../components/Shell';
import type { Department, Employee, Page, Position } from '../types';

export function EmployeesPage() {
  const auth = useAuth();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState<Page<Employee> | null>(null);
  const [error, setError] = useState('');

  useEffect(() => {
    const params = new URLSearchParams({ page: String(page), limit: '20' });
    if (query) params.set('search', query);
    api<Page<Employee>>(`/api/v1/employees?${params.toString()}`)
      .then(setData)
      .catch((err: unknown) => setError(errorText(err)));
  }, [page, query]);

  return (
    <section>
      <PageTitle title="Employees" hint="Directory search does not run as SQL.">
        {auth.can('employees.create') ? <Link className="btn" to="/employees/new">Add employee</Link> : null}
      </PageTitle>
      <form className="toolbar" onSubmit={(event) => { event.preventDefault(); setPage(1); setQuery(search.trim()); }}>
        <input value={search} onChange={(e) => setSearch(e.target.value)} placeholder="Name or staff number" aria-label="Search employees" />
        <button className="btn" type="submit">Search</button>
      </form>
      {error ? <p className="alert">{error}</p> : null}
      <div className="table-wrap">
        <table>
          <thead>
            <tr><th>Staff no.</th><th>Name</th><th>Department</th><th>Position</th><th>Status</th><th>Hired</th></tr>
          </thead>
          <tbody>
            {data?.items.length === 0 ? <tr><td colSpan={6} className="empty">No employees match that search.</td></tr> : null}
            {data?.items.map((employee) => (
              <tr key={employee.id}>
                <td>{employee.employeeNumber}</td>
                <td><Link to={`/employees/${employee.id}`}>{employee.firstName} {employee.lastName}</Link></td>
                <td>{employee.department.name}</td>
                <td>{employee.position.title}</td>
                <td><span className={`badge ${employee.employmentStatus}`}>{employee.employmentStatus}</span></td>
                <td>{employee.hireDate}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data ? (
        <div className="toolbar" style={{ marginTop: 12 }}>
          <button className="btn secondary" type="button" disabled={page <= 1} onClick={() => setPage((value) => value - 1)}>Previous</button>
          <span className="muted">Page {data.page} · {data.total} people</span>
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

  useEffect(() => {
    api<Employee>(`/api/v1/employees/${id}`)
      .then(setEmployee)
      .catch((err: unknown) => setError(errorText(err)));
  }, [id]);

  const sensitive = employee?.salary !== undefined || employee?.phone !== undefined;

  return (
    <section>
      <PageTitle title={employee ? `${employee.firstName} ${employee.lastName}` : 'Employee'} hint={employee?.employeeNumber}>
        {auth.can('employees.update') && employee ? <Link className="btn" to={`/employees/${employee.id}/edit`}>Edit</Link> : null}
      </PageTitle>
      {notice ? <p className="ok">{notice}</p> : null}
      {error ? <p className="alert">{error}</p> : null}
      {!employee && !error ? <p>Loading…</p> : null}
      {employee ? (
        <div className="panel">
          <p>Department: {employee.department.name}</p>
          <p>Position: {employee.position.title}</p>
          <p>Status: {employee.employmentStatus}</p>
          <p>Hired: {employee.hireDate}</p>
          {sensitive ? (
            <>
              <p>Phone: {employee.phone || '—'}</p>
              <p>Personal email: {employee.personalEmail || '—'}</p>
              <p>Address: {employee.address || '—'}</p>
              <p>Salary: {employee.salary ?? '—'}</p>
              <p>Login: {employee.account ? `${employee.account.email} (${employee.account.role})` : 'No account'}</p>
            </>
          ) : <p className="muted">Private contact details and salary are hidden from colleagues.</p>}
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
  const [departments, setDepartments] = useState<Department[]>([]);
  const [positions, setPositions] = useState<Position[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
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

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    if (!form.firstName.trim() || !form.lastName.trim() || !form.hireDate || !form.departmentId || !form.positionId) {
      setError('Name, hire date, department, and position are required.');
      return;
    }
    setBusy(true);
    const salary = form.salary.trim() === '' ? null : Number(form.salary);
    if (salary !== null && Number.isNaN(salary)) {
      setError('Salary must be a number.');
      setBusy(false);
      return;
    }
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
      if (form.createAccount) {
        body.account = { email: form.accountEmail.trim(), role: form.role };
      }
      const created = await api<{ employee: Employee; emailSent?: boolean; invitationPending?: boolean }>('/api/v1/employees', {
        method: 'POST',
        body: JSON.stringify(body),
      });
      if (created.invitationPending) {
        navigate(`/employees/${created.employee.id}`, {
          state: {
            notice: created.emailSent
              ? 'Account created and the invitation email was sent.'
              : 'Account saved. The invitation email was not delivered. An administrator can resend it from Users.',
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

  const roles = auth.me?.user.role === 'administrator'
    ? ['employee', 'hr_manager', 'administrator']
    : ['employee'];

  return (
    <section>
      <PageTitle title={editing ? 'Edit employee' : 'New employee'} />
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      <form className="panel form" onSubmit={(event) => void onSubmit(event)}>
        <div className="grid-2">
          <label>First name<input value={form.firstName} onChange={(e) => set('firstName', e.target.value)} required /></label>
          <label>Last name<input value={form.lastName} onChange={(e) => set('lastName', e.target.value)} required /></label>
          <label>Hire date<input type="date" value={form.hireDate} onChange={(e) => set('hireDate', e.target.value)} required /></label>
          <label>Status
            <select value={form.employmentStatus} onChange={(e) => set('employmentStatus', e.target.value)} disabled={!editing}>
              <option value="active">active</option>
              <option value="on_leave">on leave</option>
              <option value="suspended">suspended</option>
              <option value="terminated">terminated</option>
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
            <label><span><input type="checkbox" checked={form.createAccount} onChange={(e) => set('createAccount', e.target.checked)} /> Create a login and send an invitation</span></label>
            {form.createAccount ? (
              <div className="grid-2">
                <label>Login email<input type="email" value={form.accountEmail} onChange={(e) => set('accountEmail', e.target.value)} required /></label>
                <label>Role
                  <select value={form.role} onChange={(e) => set('role', e.target.value)}>
                    {roles.map((role) => <option key={role} value={role}>{role}</option>)}
                  </select>
                </label>
              </div>
            ) : null}
          </>
        ) : null}
        <button className="btn" disabled={busy} type="submit">{busy ? 'Saving…' : 'Save'}</button>
      </form>
    </section>
  );
}
