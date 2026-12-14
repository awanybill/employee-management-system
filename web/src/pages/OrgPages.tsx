import { useEffect, useState, type FormEvent } from 'react';
import { api, errorText } from '../api';
import { useAuth } from '../auth';
import { PageTitle } from '../components/Shell';
import type { Department, Employee, Page, Position } from '../types';

export function DepartmentsPage() {
  const auth = useAuth();
  const [rows, setRows] = useState<Department[]>([]);
  const [employees, setEmployees] = useState<Employee[]>([]);
  const [name, setName] = useState('');
  const [code, setCode] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
  const [includeInactive, setIncludeInactive] = useState(false);

  function load(inactive: boolean) {
    const query = inactive ? '?includeInactive=true' : '';
    api<Department[]>(`/api/v1/departments${query}`).then(setRows).catch((err: unknown) => setError(errorText(err)));
  }

  useEffect(() => { load(includeInactive); }, [includeInactive]);
  useEffect(() => {
    if (!auth.can('departments.manage')) return;
    api<Page<Employee>>('/api/v1/employees?page=1&limit=100').then((page) => setEmployees(page.items)).catch(() => undefined);
  }, [auth]);

  async function create(event: FormEvent) {
    event.preventDefault();
    setError('');
    try {
      await api('/api/v1/departments', { method: 'POST', body: JSON.stringify({ name, code, description: description || null }) });
      setName(''); setCode(''); setDescription('');
      load(includeInactive);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function toggle(row: Department) {
    try {
      await api(`/api/v1/departments/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !row.isActive }) });
      load(includeInactive);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function setManager(departmentId: number, employeeId: string) {
    try {
      await api(`/api/v1/departments/${departmentId}/manager`, {
        method: 'PATCH',
        body: JSON.stringify({ employeeId: employeeId ? Number(employeeId) : null }),
      });
      load(includeInactive);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section>
      <PageTitle title="Departments" hint="Departments are deactivated, not deleted." />
      {error ? <p className="alert">{error}</p> : null}
      <label className="toolbar"><span><input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Show inactive</span></label>
      {auth.can('departments.manage') ? (
        <form className="panel form" onSubmit={(event) => void create(event)} style={{ marginBottom: 16 }}>
          <div className="grid-2">
            <label>Name<input value={name} onChange={(e) => setName(e.target.value)} required /></label>
            <label>Code<input value={code} onChange={(e) => setCode(e.target.value)} required /></label>
          </div>
          <label>Description<input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <button className="btn" type="submit">Add department</button>
        </form>
      ) : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Name</th><th>Code</th><th>Manager</th><th>Active</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 ? <tr><td colSpan={5} className="empty">No departments.</td></tr> : null}
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.name}</td>
                <td>{row.code}</td>
                <td>
                  {auth.can('departments.manage') ? (
                    <select value={row.manager?.id ?? ''} onChange={(e) => void setManager(row.id, e.target.value)} aria-label={`Manager for ${row.name}`}>
                      <option value="">None</option>
                      {employees.map((employee) => <option key={employee.id} value={employee.id}>{employee.firstName} {employee.lastName}</option>)}
                    </select>
                  ) : row.manager ? `${row.manager.firstName} ${row.manager.lastName}` : '—'}
                </td>
                <td>{row.isActive ? 'yes' : 'no'}</td>
                <td>{auth.can('departments.manage') ? <button className="btn secondary" type="button" onClick={() => void toggle(row)}>{row.isActive ? 'Deactivate' : 'Activate'}</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export function PositionsPage() {
  const auth = useAuth();
  const [rows, setRows] = useState<Position[]>([]);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [error, setError] = useState('');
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
      load(includeInactive);
    } catch (err) {
      setError(errorText(err));
    }
  }

  async function toggle(row: Position) {
    try {
      await api(`/api/v1/positions/${row.id}`, { method: 'PATCH', body: JSON.stringify({ isActive: !row.isActive }) });
      load(includeInactive);
    } catch (err) {
      setError(errorText(err));
    }
  }

  return (
    <section>
      <PageTitle title="Positions" hint="A job title is not a permission role." />
      {error ? <p className="alert">{error}</p> : null}
      <label className="toolbar"><span><input type="checkbox" checked={includeInactive} onChange={(e) => setIncludeInactive(e.target.checked)} /> Show inactive</span></label>
      {auth.can('positions.manage') ? (
        <form className="panel form" onSubmit={(event) => void create(event)} style={{ marginBottom: 16 }}>
          <label>Title<input value={title} onChange={(e) => setTitle(e.target.value)} required /></label>
          <label>Description<input value={description} onChange={(e) => setDescription(e.target.value)} /></label>
          <button className="btn" type="submit">Add position</button>
        </form>
      ) : null}
      <div className="table-wrap">
        <table>
          <thead><tr><th>Title</th><th>Description</th><th>Active</th><th></th></tr></thead>
          <tbody>
            {rows.length === 0 ? <tr><td colSpan={4} className="empty">No positions.</td></tr> : null}
            {rows.map((row) => (
              <tr key={row.id}>
                <td>{row.title}</td>
                <td>{row.description || '—'}</td>
                <td>{row.isActive ? 'yes' : 'no'}</td>
                <td>{auth.can('positions.manage') ? <button className="btn secondary" type="button" onClick={() => void toggle(row)}>{row.isActive ? 'Deactivate' : 'Activate'}</button> : null}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
