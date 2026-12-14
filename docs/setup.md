# Setup notes

The commands in the root README are the normal path. This file explains the decisions a marker needs.

## Databases

`ems` is the application database. `ems_test` is used only by `npm test`. The test setup refuses to run unless the database name ends in `_test`, so the tests cannot wipe the application database.

Migrations live in `backend/migrations` and are applied in filename order. Each file runs in one transaction where MySQL allows it. A `schema_migrations` table records the filename. Running the command twice does not repeat completed files.

The schema uses InnoDB and `utf8mb4`. Foreign keys are real constraints. People are not hard-deleted. Termination sets the employee status and deactivates the login.

## First administrator

`npm run seed` reads `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` from the environment. It refuses a password shorter than 12 characters. The password is hashed with bcrypt before it is stored. The seed creates one employee profile and one user row for that person, in a single transaction. Repeating the seed does not change the existing password.

`must_change_password` is true until that person changes it. Until then, the access token can only be used for the profile, password change, refresh, and logout routes.

## Mail and invitations

Creating a login does this in order:

1. Insert the employee, the user, and a hashed single-use invitation token.
2. Commit that transaction.
3. Send the email.

The SMTP call is never inside the database transaction. If delivery fails, the account and the unused invitation remain. `POST /api/v1/users/:id/invite` sends a new link. The response tells the administrator whether the email was sent. The raw token is only placed in the email, never in the JSON response.

Password reset uses the same rule. The HTTP response is identical whether or not the email exists, so the API does not reveal which addresses are registered.

## Time

Timestamps are stored in UTC. Attendance "today" and the late rule use `APP_TIMEZONE`. A check-in after `WORK_START_TIME` plus `LATE_GRACE_MINUTES` is stored as `late` immediately. Changing the setting later does not rewrite old days. The grace minute itself is still on time: 09:15 is present when the start is 09:00 and the grace is 15 minutes. 09:16 is late.

## Tests

```bash
npm test
```

The tests cover login lockout, refresh-token rotation, reuse detection, logout, password change, password reset, the last-administrator rule, invitation delivery failure, salary visibility, SQL injection in search text, attendance, and leave balances. They call the HTTP API and then read MySQL to confirm the rows.
