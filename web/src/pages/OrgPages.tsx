import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { PageTitle } from '../components/Shell';
import { Loading, useConfirm } from '../components/ui';
import type { Department, Employee, Page, Position } from '../types';

export function DepartmentsPage() {
  const auth = useAuth();
  const confirm = useConfirm();
  const [rows, setRows] = useState<Department[] | null>(null);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);

  function load(inactive: boolean) {
    const query = inactive ? '?includeInactive=true' : '';
    api<Department[]>(`/api/v1/departments${query}`).then(setRows).catch((err: unknown) => setError(errorText(err)));
  }

  useEffect(() => { load(includeInactive); }, [includeInactive]);
  useEffect(() => {
    if (!auth.can('departments.manage')) return;
    api<Page<Employee>>('/api/v1/employees?page=1&limit=100&status=active').then((page) => setEmployees(page.items)).catch(() => undefined);
  }, [auth]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setError('');
    setNotice('');
    try {
      await api('/api/v1/departments', { method: 'POST', body: JSON.stringify({ name, code, description: description || null }) });
      setName(''); setCode(''); setDescription('');
      setNotice('Department added.');
      load(includeInactive);
    } catch (err) {
      setError(errorText(err));
    }
  }

  function toggle(row: Department) {
    confirm.ask({
      title: row.isActive ? `Deactivate ${row.name}?` : `Activate ${row.name}?`,
      body: 'Departments are deactivated, not deleted. Existing employee records stay in place.',
      confirmLabel: row.isActive ? 'Deactivate' : 'Activate',
      danger: row.isActive,
      action: async () => {
        try {
          await api(`/api/v1/departments/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !row.isActive }) });
          setNotice(row.isActive ? 'Department deactivated.' : 'Department activated.');
          load(includeInactive);
        } catch (err) {
          setError(errorText(err));
        }
      },
    });
  }

  async function setManager(departmentId: number, employeeId: string) {
    setError('');
    try {
      await api(`/api/v1/departments/${departmentId}/manager`, {
        method: 'PATCH',
        body: JSON.stringify({ employeeId: employeeId ? Number(employeeId) : null }),
      });
      setNotice('Manager updated.');
      load(includeInactive);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section>
      <PageTitle title="Departments" hint="A department can have one manager. Deactivating it does not remove people." />
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      <label className="inline toolbar"><input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Show inactive</label>
      {auth.can('departments.manage') ? (
        <form className="panel form" onSubmit={(event) => void create(event)} style={{ marginBottom: 16 }}>
          <h2>Add a department</h2>
          <div className="grid-2">
            <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
            <label>Code<input value={code} onChange={(e) => setCode(e.target.value)} required /></label>
          </div>
          <label>Description<input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <button className="btn" type="submit">Add department</button>
        </form>
      ) : null}
      {!rows ? <Loading label="Loading departments…" /> : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Code</th><th>Manager</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows?.length === 0 ? <tr><td colSpan={5}><div className="empty-state"><strong>No departments</strong></div></td></tr> : null}
            {rows?.map((row) => (
              <tr key={row.id}>
                <td>{row.name}{row.description ? <div className="muted">{row.description}</div> : null}</td>
                <td>{row.code}</td>
                <td>
                  {auth.can('departments.manage') ? (
                    <select value={row.manager?.id ?? ''} onChange={(e) => void setManager(row.id, e.target.value)} aria-label={`Manager for ${row.name}`}>
                      <option value="">None</option>
                      {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.firstName} {employee.lastName}</option>)}
                    </select>
                  ) : row.manager ? `${row.manager.firstName} ${row.manager.lastName}` : '—'}
                </td>
                <td><span className={`badge ${row.isActive ? 'active' : 'inactive'}`}>{row.isActive ? 'Active' : 'Inactive'}</span></td>
                <td>{auth.can('departments.manage') ? <button className="btn secondary" type="button" onClick={() => toggle(row)}>{row.isActive ? 'Deactivate' : 'Activate'}</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {confirm.dialog}
    </section>
  );
}

export function PositionsPage() {
  const auth = useAuth();
  const confirm = useConfirm();
  const [rows, setRows] = useState<Position[] | null>(null);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);

  function load(inactive: boolean) {
    const query = inactive ? '?includeInactive=true' : '';
    api<Position[]>(`/api/v1/positions${query}`).then(setRows).catch((err: unknown) => setError(errorText(err)));
  }

  useEffect(() => { load(includeInactive); }, [includeInactive]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/v1/positions', { method: 'POST', body: JSON.stringify({ title, description: description || null }) });
      setTitle(''); setDescription('');
      setNotice('Position added.');
      load(includeInactive);
    } catch (err) {
      setError(errorText(err));
    }
  }

  function toggle(row: Position) {
    confirm.ask({
      title: row.isActive ? `Deactivate ${row.title}?` : `Activate ${row.title}?`,
      body: 'A job title is not a permission role. Deactivating it does not change anyone’s login.',
      confirmLabel: row.isActive ? 'Deactivate' : 'Activate',
      danger: row.isActive,
      action: async () => {
        try {
          await api(`/api/v1/positions/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !row.isActive }) });
          setNotice(row.isActive ? 'Position deactivated.' : 'Position activated.');
          load(includeInactive);
        } catch (err) {
          setError(errorText(err));
        }
      },
    });
  }

  return (
    <section>
      <PageTitle title="Positions" hint="A job title is not a permission role." />
      {error ? <p className="alert">{error}</p> : null}
      {notice ? <p className="ok">{notice}</p> : null}
      <label className="inline toolbar"><input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Show inactive</label>
      {auth.can('positions.manage') ? (
        <form className="panel form" onSubmit={(event) => void create(event)} style={{ marginBottom: 16 }}>
          <h2>Add a position</h2>
          <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
          <label>Description<input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <button className="btn" type="submit">Add position</button>
        </form>
      ) : null}
      {!rows ? <Loading label="Loading positions…" /> : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Description</th><th>Status</th><th></th></tr></thead>
          <tbody>
            {rows?.length === 0 ? <tr><td colSpan={4}><div className="empty-state"><strong>No positions</strong></div></td></tr> : null}
            {rows?.map((row) => (
              <tr key={row.id}>
                <td>{row.title}</td>
                <td>{row.description || '—'}</td>
                <td><span className={`badge ${row.isActive ? 'active' : 'inactive'}`}>{row.isActive ? 'Active' : 'Inactive'}</span></td>
                <td>{auth.can('positions.manage') ? <button className="btn secondary" type="button" onClick={() => toggle(row)}>{row.isActive ? 'Deactivate' : 'Activate'}</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {confirm.dialog}
    </section>
  );
}
