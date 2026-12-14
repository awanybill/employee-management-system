# Architecture

```text
React web app  ─┐
                ├─ HTTPS JSON ─ Express API ─ MySQL 8
Expo mobile app ┘                    │
                                     └─ SMTP (invitation and password reset)
```

The web and mobile applications are not in this repository yet. They will call `/api/v1` only.

## Backend layers

| Folder | Job |
|---|---|
| `src/routes` | URL, validation, status codes |
| `src/middleware` | JWT check, permission check, rate limits, errors |
| `src/services` | Business rules |
| `src/repositories` | Parameterised SQL |
| `src/db` | Pool, migrations, seed |

A route does not build SQL. A repository does not decide whether leave can be approved.

## Accounts and employees

`employees` is the person. `users` is the login. `users.employee_id` is unique and required, so one person has at most one account and every account belongs to a person. The person's name is stored only on `employees`. The login email is stored only on `users`.

The three roles are `administrator`, `hr_manager`, and `employee`. A job title is a row in `positions`, not a role. An HR manager still has an employee profile.

HR can create employee profiles and logins whose role is `employee`. Only an administrator can assign `hr_manager` or `administrator`. An HR manager cannot edit an administrator's employee profile.

## Sessions

- Access token: signed JWT, 15 minutes, HMAC secret from the server environment. It contains the user id and a token version. It does not contain the role. The role is read from MySQL on every request.
- Refresh token: random secret. Only its SHA-256 hash is stored. It is rotated on every refresh. Presenting a revoked refresh token revokes every session for that user and increases the token version.
- Logout revokes the refresh token only. The access token expires on its own, within 15 minutes.
- Password change and password reset revoke every refresh token and increase the token version immediately.
- Five failed passwords lock that account for 15 minutes. The login error does not say whether the email exists.

Web refresh tokens use an httpOnly, SameSite=Strict cookie. Mobile refresh tokens are returned in JSON when the request sends `X-Client: mobile`.

## Invitations

Creating an account commits the employee and user rows first. The invitation token is stored next. SMTP runs only after those commits. If the email fails, the invitation stays unused and an administrator can resend it with `POST /api/v1/users/:id/invite`. The API never returns a temporary password.

## Last administrator

The service rejects a role change, deactivation, or termination that would leave zero active administrators.

## Leave length

Inclusive calendar days, including weekends. See the README for the worked example.
