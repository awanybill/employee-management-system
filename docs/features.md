# Features

This document describes the modules that are implemented and what each of the three roles can do. A job title in `positions` is not a role. The only roles are `administrator`, `hr_manager`, and `employee`.

There is no public registration. An administrator or HR manager creates the person. A login is created only when an account is requested, and the person sets the password from an invitation. The API never returns a temporary password.

## Modules

### Authentication

Email and password only. Passwords are hashed with bcrypt. Login returns a short-lived JWT access token. The role is not stored in the token; the API reads the role from MySQL on every request.

- Web refresh token: httpOnly cookie `ems_refresh`, path `/api/v1/auth`, SameSite=Strict. The browser does not also send the token in JSON.
- Mobile refresh token: returned in JSON when the request sends `X-Client: mobile`, then stored in Expo SecureStore.
- Refresh rotates the token. Reusing a revoked refresh token revokes that user's sessions and increases `token_version`.
- Logout revokes the refresh token. The access token expires on its own (15 minutes by default).
- Password change and password reset revoke every refresh token immediately.
- Five failed passwords lock that account for 15 minutes. The error does not say whether the email exists.
- Forgot-password returns the same message whether or not the email is registered.
- `must_change_password` blocks ordinary routes until the password is changed. The seeded administrator starts in this state.

### Users and roles

Administrator only. The Users screen lists accounts, changes a role, activates or deactivates an account, and resends an invitation when a password change is still required.

The last active administrator cannot be demoted, deactivated, or terminated.

### Employees

Directory with search, department filter, employment-status filter, and pagination. Search text is not executed as SQL. A profile shows department, position, status, and hire date. Salary, phone, personal email, address, and the login are shown only to someone with `employees.read_sensitive`, or on the person's own profile.

Creating an employee can optionally create a login. The employee row, user row, and invitation token are committed before SMTP runs. If the email fails, the account remains and an administrator can resend the invitation.

HR can create a login only with the role `employee`. Only an administrator can assign `hr_manager` or `administrator`. HR cannot edit an administrator's employee profile.

### Departments and positions

Departments have a code, description, active flag, and an optional manager who must be an employee. Positions are job titles. Both are deactivated rather than deleted. The seed creates one department, Administration (`ADM`), and one position, System Administrator, for the first account.

### Attendance

One row per employee per date. The person checks in and checks out. The server marks the day `present` or `late` using `APP_TIMEZONE`, `WORK_START_TIME` (default 09:00), and `LATE_GRACE_MINUTES` (default 15). The client does not decide lateness. A second check-in on the same day is rejected. Approved leave that covers the day blocks check-in. An administrator or HR manager can correct a record. The correction asks for confirmation in the web app.

### Leave

Seeded types are Annual Leave (21 days, paid), Sick Leave (10 days, paid), and Unpaid Leave (365 days, unpaid). Balances are created for the year of the request.

Length is the inclusive calendar-day count, and weekends count. 1 May through 3 May is 3 days. A request that crosses into a new year is charged to the year of the start date.

The employee submits a request, sees the balance, and can cancel a pending request. A reviewer with `leave.review` approves or rejects another person's pending request, and can cancel a future approved request. The web app asks for confirmation before reject or cancel. Approving increases `used_days`. Cancelling an approved request restores the unused days according to the service rules covered by the API tests.

### Dashboard

`GET /api/v1/dashboard/summary` always includes the signed-in person's day: date, check-in, check-out, attendance status, pending leave count, and leave balances.

Organisation totals (`activeEmployees`, `checkedInToday`, `onLeaveToday`, `pendingLeaveRequests`) are included only when the caller has `dashboard.organization`. The web dashboard draws charts from `/reports/headcount`, `/reports/attendance`, and `/reports/leave` only when the caller has `reports.view`. If a report array is empty, the chart stays empty. The mobile home screen shows the same summary payload, including organisation cards only when the API returns them.

### Reports

Administrator and HR only. Headcount is current, grouped by department and employment status. Attendance and leave reports take a `from` and `to` date. The reports page shows those rows and bar summaries of the same numbers.

### Profile

Every signed-in person can read their own employee record, including their own salary, and can update phone, personal email, and address. They can change their password, which signs them out.

### Web application

React, TypeScript, and Vite. Routes cover sign-in, forgot password, reset password, accept invitation, forced password change, dashboard, employees, departments, positions, attendance, leave, users, reports, and profile. Navigation is limited to permissions returned by `GET /api/v1/auth/me`.

### Mobile application

React Native, Expo, and TypeScript. Screens cover sign-in, invitation or reset token, forced password change, home, attendance, leave, and profile. It calls the same `/api/v1` routes. It does not use cookies.

## What each role can do

| Capability | Administrator | HR manager | Employee |
|---|---|---|---|
| Organisation dashboard and reports | Yes | Yes | No. Own day only |
| Employee directory | Yes | Yes | Yes. Salary and private contact details of other people are hidden |
| Create and edit employees | Yes | Yes, except an administrator's profile | No |
| Create a login | Any of the three roles | `employee` only | No |
| Change roles, deactivate accounts, resend invitations | Yes | No | No |
| Departments and positions | View and manage | View and manage | View |
| Check in and check out, own attendance | Yes | Yes | Yes |
| All attendance, and corrections | Yes | Yes | No |
| Request and cancel own leave | Yes | Yes | Yes |
| Review other people's leave | Yes | Yes | No |
| Own profile, own salary, password change | Yes | Yes | Yes |

Permission codes live in `backend/src/constants/access.ts`. The administrator receives every code. HR does not receive `users.read`, `users.update_role`, `users.invite`, or `roles.read`.
