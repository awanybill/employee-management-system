import { NavLink, Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';
import { labelOf } from '../format';

const groups: Array<{ label: string; links: Array<{ to: string; label: string; show: (can: (permission: string) => boolean) => boolean }> }> = [
  {
    label: 'Overview',
    links: [
      { to: '/', label: 'Dashboard', show: () => true },
      { to: '/reports', label: 'Reports', show: (can) => can('reports.view') },
    ],
  },
  {
    label: 'People',
    links: [
      { to: '/employees', label: 'Employees', show: (can) => can('employees.read') },
      { to: '/departments', label: 'Departments', show: (can) => can('departments.read') },
      { to: '/positions', label: 'Positions', show: (can) => can('positions.read') },
      { to: '/users', label: 'Accounts', show: (can) => can('users.read') },
    ],
  },
  {
    label: 'Time',
    links: [
      { to: '/attendance', label: 'Attendance', show: (can) => can('attendance.read_own') || can('attendance.read_all') },
      { to: '/leave', label: 'Leave', show: (can) => can('leave.read_own') || can('leave.read_all') },
    ],
  },
  {
    label: 'Account',
    links: [{ to: '/profile', label: 'My profile', show: () => true }],
  },
];

export function Shell() {
  const auth = useAuth();
  if (!auth.ready) return <p className="main loading">Restoring your session…</p>;
  if (!auth.me) return <Navigate to="/login" replace />;
  if (auth.me.user.mustChangePassword) return <Navigate to="/change-password" replace />;

  const name = `${auth.me.employee.firstName} ${auth.me.employee.lastName}`;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <strong>EMS</strong>
          <span>Workforce administration</span>
        </div>
        <nav className="nav">
          {groups.map((group) => {
            const links = group.links.filter((link) => link.show(auth.can));
            if (links.length === 0) return null;
            return (
              <div className="nav-group" key={group.label}>
                <div className="nav-label">{group.label}</div>
                {links.map((link) => (
                  <NavLink key={link.to} to={link.to} end={link.to === '/'}>
                    {link.label}
                  </NavLink>
                ))}
              </div>
            );
          })}
        </nav>
        <div className="who">
          {name}
          <small>{labelOf(auth.me.user.role)}</small>
        </div>
      </aside>
      <div className="workspace">
        <header className="topbar">
          <div>
            <p className="eyebrow">Employee Management System</p>
            <strong>{name}</strong>
          </div>
          <div className="top-actions">
            <span className="badge role">{labelOf(auth.me.user.role)}</span>
            <button className="btn secondary" type="button" onClick={() => void auth.logout()}>Log out</button>
          </div>
        </header>
        <main className="main">
          <Outlet />
        </main>
      </div>
    </div>
  );
}

export function PageTitle({ title, hint, children }: { title: string; hint?: string; children?: React.ReactNode }) {
  return (
    <div className="page-head">
      <div>
        <h1>{title}</h1>
        {hint ? <p className="muted">{hint}</p> : null}
      </div>
      {children}
    </div>
  );
}
