# REST API

Base path: `/api/v1`

Success:

```json
{ "success": true, "data": {} }
```

Failure:

```json
{ "success": false, "error": { "code": "VALIDATION_ERROR", "message": "...", "details": [] } }
```

Lists use `page` and `limit`. `limit` cannot be higher than 100. The API uses camelCase. MySQL columns stay snake_case.

Send the access token as `Authorization: Bearer <token>`. The web client stores the refresh token in an httpOnly cookie named `ems_refresh`. A mobile client sends `X-Client: mobile` and receives the refresh token in JSON. Send it back to `/auth/refresh` in the body. Do not send both the cookie and the body.

Access tokens expire after 15 minutes by default. They contain the user id and a token version. The role is read from MySQL on every request, so a demotion applies immediately. Refresh tokens are random secrets. Only their SHA-256 hashes are stored. Each refresh revokes the old token and issues a new one. Presenting a revoked token revokes every session for that user.

## Authentication

| Method | Path | Who | Purpose |
|---|---|---|---|
| POST | /auth/login | public | Email and password. Unknown email, wrong password, lockout, and inactive accounts return the same 401 message. |
| POST | /auth/refresh | refresh cookie or body | Rotate the refresh token. |
| POST | /auth/logout | public | Revoke the presented refresh token and clear the cookie. |
| POST | /auth/forgot-password | public | Always returns the same message. |
| POST | /auth/reset-password | single-use token | Sets a new password, revokes all sessions, and rejects the token the second time. Invitation links use this route too. |
| POST | /auth/change-password | signed in | Requires the current password. Revokes all sessions. |
| GET | /auth/me | signed in | Account, employee summary, and permission codes. Allowed before the first password change. |

Five wrong passwords lock that account for 15 minutes. Login and password-reset routes are also rate limited.

New passwords need 8 to 72 characters, including a letter and a number. The seeded administrator password must be at least 12 characters.

## Accounts and roles

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | /users | users.read | Account list. Administrator only. |
| GET | /users/:id | users.read | One account. |
| PATCH | /users/:id | users.update_role | Change `role` or `isActive`. |
| POST | /users/:id/invite | users.invite | Resend the set-password email. |
| GET | /roles | roles.read | Roles and their permission codes. |

An HR manager may create an employee profile and a login whose role is `employee`. Only an administrator may assign `hr_manager` or `administrator`. The last active administrator cannot be deactivated, demoted, or terminated.

## Employees, departments, and positions

| Method | Path | Permission | Purpose |
|---|---|---|---|
| GET | /employees/me | signed in | Own profile, including own salary. |
| PATCH | /employees/me | employees.update_own | Phone, address, and personal email only. |
| GET | /employees | employees.read | Directory. Salary and private fields are removed unless the caller is HR, an administrator, or the employee themselves. |
| POST | /employees | employees.create | Create the person. Optional `account` creates the login in the same transaction, then sends mail. The response includes `emailSent` and `invitationPending`. If mail fails, `emailSent` is false and the unused invitation can be resent. |
| GET | /employees/:id | employees.read | One profile, with the same field rules. |
| PATCH | /employees/:id | employees.update | HR fields, including salary, department, position, and status. An HR manager cannot edit an administrator profile. |
| GET, POST, PATCH | /departments | read or manage | Deactivate a department instead of deleting it. |
| PATCH | /departments/:id/manager | departments.manage | The manager must belong to that department. |
| GET, POST, PATCH | /positions | read or manage | Job titles. A title is not a permission role. |

Search text is a bound parameter. A value such as `' OR 1=1` is not SQL.

## Attendance

A person can check in once per calendar day in `APP_TIMEZONE`. The status is calculated on the server. A second check-in returns 409. Check-in is rejected when approved leave covers that date.

| Method | Path | Permission |
|---|---|---|
| POST | /attendance/check-in | attendance.check_in_own |
| POST | /attendance/check-out | attendance.check_in_own |
| GET | /attendance/me | attendance.read_own |
| GET | /attendance | attendance.read_all |
| PATCH | /attendance/:id | attendance.correct |

## Leave

Days are inclusive calendar days, including weekends. Saturday through Sunday is 2 days. Pending and approved requests block overlapping dates. Approval locks the balance row and increases `used_days` in the same transaction. Nobody can approve their own request. The employee can cancel a pending request. HR or an administrator can cancel an approved request that has not started, and the balance is restored.

| Method | Path | Permission |
|---|---|---|
| GET | /leave-types | signed in |
| GET | /leave-balances/me | leave.read_own |
| GET | /leave-balances?employeeId= | leave.read_all |
| POST | /leave-requests | leave.create_own |
| GET | /leave-requests/me | leave.read_own |
| GET | /leave-requests | leave.read_all |
| POST | /leave-requests/:id/cancel | owner, or leave.review for an approved future request |
| POST | /leave-requests/:id/approve | leave.review |
| POST | /leave-requests/:id/reject | leave.review |

## Dashboard and reports

| Method | Path | Who |
|---|---|---|
| GET | /dashboard/summary | Signed-in users see their own summary. HR and administrators also receive organisation totals. |
| GET | /reports/headcount | reports.view |
| GET | /reports/attendance?from=&to= | reports.view |
| GET | /reports/leave?from=&to= | reports.view |

## Status codes

| Code | Meaning |
|---|---|
| 201 | Created |
| 200 | Success |
| 400 | Invalid input, or a used or expired reset token |
| 401 | Not signed in, or the login failed |
| 403 | Signed in, but the role does not allow the action, or the password must be changed first |
| 404 | Missing record or route |
| 409 | Duplicate email, overlapping leave, double check-in, or the last administrator |
| 429 | Rate limit |

## Security controls

- SQL uses parameterised statements. User text is never concatenated into the statement.
- Passwords are bcrypt hashes. The API never returns them.
- Reset and refresh tokens are stored as SHA-256 hashes.
- Password change, password reset, and detected token reuse increment `token_version` and revoke refresh tokens.
- CORS allows only `WEB_ORIGIN`, with credentials.
- Helmet sets the API security headers.
- Secrets are read from the environment. Only the public API address belongs in a future client.
