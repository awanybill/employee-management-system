import { NavLink, Navigate, Outlet } from 'react-router-dom';
import { useAuth } from '../auth';

const links: Array<{ to: string; label: string; show: (can: (permission: string) => boolean) => boolean }> = [
  { to: '/', label: 'Dashboard', show: () => true },
  { to: '/employees', label: 'Employees', show: (can) => can('employees.read') },
  { to: '/departments', label: 'Departments', show: (can) => can('departments.read') },
  { to: '/positions', label: 'Positions', show: (can) => can('positions.read') },
  { to: '/attendance', label: 'Attendance', show: (can) => can('attendance.read_own') || can('attendance.read_all') },
  { to: '/leave', label: 'Leave', show: (can) => can('leave.read_own') || can('leave.read_all') },
  { to: '/users', label: 'Users', show: (can) => can('users.read') },
  { to: '/reports', label: 'Reports', show: (can) => can('reports.view') },
  { to: '/profile', label: 'Profile', show: () => true },
];

export function Shell() {
  const auth = useAuth();
  if (!auth.ready) return <p className="main">Loading session…</p>;
  if (!auth.me) return <Navigate to="/login" replace />;
  if (auth.me.user.mustChangePassword) return <Navigate to="/change-password" replace />;

  return (
    <div className="shell">
      <aside className="sidebar">
        <div className="brand">
          <strong>EMS</strong>
          <span>Employee Management</span>
        </div>
        <nav className="nav">
          {links.filter((link) => link.show(auth.can)).map((link) => (
            <NavLink key={link.to} to={link.to} end={link.to === '/'}>
              {link.label}
            </NavLink>
          ))}
        </nav>
        <div className="who">
          {auth.me.employee.firstName} {auth.me.employee.lastName}
          <small>{auth.me.user.role.replace('_', ' ')} · {auth.me.user.email}</small>
          <button className="btn secondary" type="button" onClick={() => void auth.logout()} style={{ marginTop: 8 }}>
            Log out
          </button>
        </div>
      </aside>
      <main className="main">
        <Outlet />
      </main>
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
