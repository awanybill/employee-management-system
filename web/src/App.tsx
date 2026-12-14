import { Navigate, Route, Routes } from 'react-router-dom';
import { Shell } from './components/Shell';
import { AttendancePage } from './pages/AttendancePage';
import { ChangePasswordPage, ForgotPage, LoginPage, TokenPasswordPage } from './pages/AuthPages';
import { DashboardPage } from './pages/DashboardPage';
import { EmployeeDetailPage, EmployeeFormPage, EmployeesPage } from './pages/EmployeesPage';
import { LeavePage } from './pages/LeavePage';
import { DepartmentsPage, PositionsPage } from './pages/OrgPages';
import { ProfilePage, ReportsPage, UsersPage } from './pages/UsersReportsProfile';

export function App() {
  return (
    <Routes>
      <Route path="/login" element={<LoginPage />} />
      <Route path="/forgot-password" element={<ForgotPage />} />
      <Route path="/reset-password" element={<TokenPasswordPage title="Set a new password" hint="Paste the single-use token from the email. It expires in 30 minutes." />} />
      <Route path="/accept-invite" element={<TokenPasswordPage title="Accept invitation" hint="Paste the invitation token. It can be used once and expires in 24 hours." />} />
      <Route path="/change-password" element={<ChangePasswordPage />} />
      <Route element={<Shell />}>
        <Route path="/" element={<DashboardPage />} />
        <Route path="/employees" element={<EmployeesPage />} />
        <Route path="/employees/new" element={<EmployeeFormPage />} />
        <Route path="/employees/:id" element={<EmployeeDetailPage />} />
        <Route path="/employees/:id/edit" element={<EmployeeFormPage />} />
        <Route path="/departments" element={<DepartmentsPage />} />
        <Route path="/positions" element={<PositionsPage />} />
        <Route path="/attendance" element={<AttendancePage />} />
        <Route path="/leave" element={<LeavePage />} />
        <Route path="/users" element={<UsersPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/profile" element={<ProfilePage />} />
      </Route>
      <Route path="*" element={<Navigate to="/" replace />} />
    </Routes>
  );
}
