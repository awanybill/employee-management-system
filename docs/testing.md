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

14 December 2026. Node.js v22.23.3. MySQL 8.0.46. Details and the test list are in [testing-summary.md](testing-summary.md).

| Command | Result |
|---|---|
| `npm test` | 18 passed, 6 files, 9.6 seconds. Expected stderr: `Invitation email failed: SMTP delivery failed`. |
| `npm run typecheck` | Passed for the API, web app, and mobile app. |
| `npm run build:api` | Passed. |
| `npm run build:web` | Passed. Production bundle: CSS 7.80 kB, JavaScript 224.59 kB. |
| `npm --prefix mobile run typecheck` | Passed. |
| `npx --prefix mobile expo config --type public` | Exited 0. |

Web screenshots of the signed-in dashboard, employee directory, and employee profile were captured with headless Chromium. They are in [screenshots/](screenshots/). No phone or emulator was available, so there is no mobile screenshot.
