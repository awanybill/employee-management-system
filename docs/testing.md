# Testing

Automated tests cover the API against a real MySQL 8 database named `ems_test`. The name must end in `_test`. Email is replaced by an in-memory recorder, so a failed SMTP delivery can be asserted without a mailbox. The clients are checked with the TypeScript compiler and, for the web app, a production Vite build. Those checks do not replace a signed-in browser or phone walkthrough.

## Commands

From the repository root, with MySQL 8 running and `backend/.env` pointed at the test database by the test setup:

```bash
npm test
npm --prefix backend run typecheck
npm run build:api
npm --prefix web run typecheck
npm run build:web
npm --prefix mobile run typecheck
npx --prefix mobile expo config --type public
```

`npm test` is `vitest run` with file parallelism off and one worker, because the suite shares one MySQL schema.

## What the API tests exercise

- Migrations apply on an empty `ems_test` database
- Seed creates the administrator and is safe to run again
- Login, lockout, refresh rotation, refresh reuse, logout, password change, and password reset
- The last active administrator cannot be demoted, deactivated, or terminated
- HR cannot assign administrator or HR manager, and cannot edit an administrator profile
- Employee create commits the account before SMTP; a failed email leaves the invitation pending
- Leave length counts inclusive calendar days, including weekends
- Attendance is one row per employee per date, and late status is decided by the server

## Latest local run

14 December 2026, in the development environment used for the interface upgrade:

| Command | Result |
|---|---|
| `npm test` | 18 passed, 6 files, about 8.8 seconds. MySQL was already running. Expected stderr: `Invitation email failed: SMTP delivery failed`. |
| `npm --prefix backend run typecheck` and `npm run build:api` | Passed. |
| `npm --prefix web run typecheck` and `npm run build:web` | Passed. Production bundle: CSS 7.80 kB, JS 224.59 kB. |
| `npm --prefix mobile run typecheck` | Passed. |
| `npx --prefix mobile expo config --type public` | Exited 0. |

Screenshots were not captured. No Chrome or Chromium binary was installed, and a signed-in capture would change the seeded administrator password.
