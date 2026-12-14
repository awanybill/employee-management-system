# Architecture

The repository contains three applications and one database. The web and mobile clients call `/api/v1` only. They do not open MySQL and they do not hold the JWT secret.

```mermaid
flowchart LR
  Web["React web<br/>Vite, port 5173"]
  Mobile["Expo mobile<br/>SecureStore"]
  API["Express API<br/>/api/v1, port 3000"]
  DB[("MySQL 8")]
  Mail["SMTP"]
  Web -->|"JSON + httpOnly refresh cookie"| API
  Mobile -->|"JSON + X-Client: mobile"| API
  API --> DB
  API --> Mail
```

## Technology stack

| Part | Choice |
|---|---|
| Web | React, TypeScript, Vite, React Router |
| Mobile | React Native, Expo, TypeScript, Expo SecureStore |
| API | Node.js, Express, TypeScript |
| Database | MySQL 8 |
| Auth | Email and password, bcrypt, JWT access token, rotating refresh token |
| Mail | SMTP after the account row is committed |

Supabase, Firebase, MongoDB, and Google sign-in are not used. Charts in the clients are drawn from report and dashboard responses. They are not a separate analytics service and they do not contain sample series.

## Backend layers

| Folder | Job |
|---|---|
| `backend/src/routes` | URL, validation, status codes |
| `backend/src/middleware` | JWT check, permission check, rate limits, errors |
| `backend/src/services` | Business rules |
| `backend/src/repositories` | Parameterised SQL |
| `backend/src/db` | Pool, migrations, seed |

A route does not build SQL. A repository does not decide whether leave can be approved.

## Accounts and employees

`employees` is the person. `users` is the login. `users.employee_id` is unique and required, so one person has at most one account and every account belongs to a person. The person's name is stored only on `employees`. The login email is stored only on `users`.

The three roles are `administrator`, `hr_manager`, and `employee`. A job title is a row in `positions`, not a role. An HR manager still has an employee profile.

HR can create employee profiles and logins whose role is `employee`. Only an administrator can assign `hr_manager` or `administrator`. An HR manager cannot edit an administrator's employee profile.

## Use cases

```mermaid
flowchart TB
  Admin[Administrator]
  HR[HR manager]
  Emp[Employee]
  Admin --> A1[Manage roles and accounts]
  Admin --> A2[Invite and resend invitation]
  Admin --> A3[Correct attendance]
  Admin --> A4[Review leave]
  Admin --> A5[View organisation dashboard and reports]
  HR --> H1[Create and edit employees]
  HR --> H2[Create employee logins only]
  HR --> H3[Manage departments and positions]
  HR --> H4[Review leave and correct attendance]
  HR --> H5[View organisation dashboard and reports]
  Emp --> E1[View directory and own profile]
  Emp --> E2[Check in and check out]
  Emp --> E3[Request, view, and cancel own leave]
  Emp --> E4[See own salary and leave balances]
```

## Sessions

```mermaid
sequenceDiagram
  participant Client
  participant API
  participant DB
  Client->>API: POST /auth/login
  API->>DB: Check password and lockout
  API-->>Client: Access JWT
  Note over Client,API: Web also sets httpOnly cookie ems_refresh.<br/>Mobile sends X-Client: mobile and receives refreshToken JSON.
  Client->>API: GET /employees with Bearer access token
  API->>DB: Load user, role, token_version
  API-->>Client: Data or 401
  Client->>API: POST /auth/refresh
  API->>DB: Rotate refresh hash
  API-->>Client: New access JWT
  Note over API,DB: A reused revoked refresh token revokes every session and increments token_version.
```

- Access token: signed JWT, 15 minutes, HMAC secret from the server environment. It contains the user id and a token version. It does not contain the role. The role is read from MySQL on every request.
- Refresh token: random secret. Only its SHA-256 hash is stored. It is rotated on every refresh. Presenting a revoked refresh token revokes every session for that user and increases the token version.
- Logout revokes the refresh token only. The access token expires on its own, within 15 minutes.
- Password change and password reset revoke every refresh token and increase the token version immediately.
- Five failed passwords lock that account for 15 minutes. The login error does not say whether the email exists.
- Web refresh uses the cookie only. Sending both the cookie and a refresh token in the body is rejected.
- `must_change_password` blocks ordinary routes until the password is changed.

## Invitations

```mermaid
sequenceDiagram
  participant Admin
  participant API
  participant DB
  participant SMTP
  Admin->>API: POST /employees with account
  API->>DB: Commit employee and user
  API->>DB: Store invitation token hash
  API->>SMTP: Send invitation
  alt Mail accepted
    API-->>Admin: emailSent true
  else Mail failed
    API-->>Admin: invitationPending true, emailSent false
    Note over Admin,API: POST /users/:id/invite can resend. No temporary password is returned.
  end
```

Creating an account commits the employee and user rows first. The invitation token is stored next. SMTP runs only after those commits.

## Last administrator

The service rejects a role change, deactivation, or termination that would leave zero active administrators.

## Leave

```mermaid
flowchart TD
  Apply[Employee submits start, end, type, reason] --> Days[Inclusive calendar days, weekends included]
  Days --> Year[Charge the year of the start date]
  Year --> Pending[Status pending]
  Pending --> Approve[Reviewer approves]
  Pending --> Reject[Reviewer rejects]
  Pending --> CancelOwn[Employee cancels]
  Approve --> Balance[used_days increases]
  Approve --> Future[Reviewer may cancel a future approved request]
```

1 May through 3 May is 3 days. A request that crosses into a new year is charged to the year of its start date.

## Attendance

```mermaid
flowchart TD
  In[POST /attendance/check-in] --> One{Already a row for this employee and date?}
  One -->|yes| Stop[Reject]
  One -->|no| Leave{Approved leave covers today?}
  Leave -->|yes| Stop
  Leave -->|no| Late{Local minutes after work start plus grace?}
  Late -->|yes| MarkLate[status late]
  Late -->|no| MarkPresent[status present]
  Out[POST /attendance/check-out] --> Same[Update the same day's row]
  Correct[PATCH /attendance/:id] --> Audit[HR or administrator correction]
```

Defaults are a 09:00 start and a 15-minute grace period, both configured on the server. The client does not decide whether a day is late.

## Entity relationship

```mermaid
erDiagram
  roles ||--o{ role_permissions : grants
  permissions ||--o{ role_permissions : included
  roles ||--o{ users : assigned
  employees ||--o| users : login
  users ||--o{ users : created_by
  departments ||--o{ employees : contains
  positions ||--o{ employees : titled
  employees ||--o{ employees : reports_to
  employees ||--o| departments : manages
  employees ||--o{ leave_balances : has
  leave_types ||--o{ leave_balances : typed
  employees ||--o{ leave_requests : submits
  leave_types ||--o{ leave_requests : typed
  users ||--o{ leave_requests : reviews
  employees ||--o{ attendance : records
  users ||--o{ attendance : corrects
  users ||--o{ refresh_tokens : sessions
  users ||--o{ password_reset_tokens : invites
  users ||--o{ audit_logs : acts
```

`departments.manager_employee_id` points at `employees`. `users.employee_id` is unique and not null. Attendance has a unique key on `(employee_id, attendance_date)`.
