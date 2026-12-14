# Testing summary

Recorded on 14 December 2026 after the submission documents were added. Commands were run from the repository root against the local MySQL 8.0.46 server. Node.js was v22.23.3.

These are compiler, build, and API results. They are not a substitute for a marker walking through the web app or the phone.

## Result

| Command | Result |
|---|---|
| `npm test` | Passed. 6 files, 18 tests, 9.6 seconds. |
| `npm run typecheck` | Passed. Backend, web, and mobile. |
| `npm run build:api` | Passed. |
| `npm run build:web` | Passed. Production files: CSS 7.80 kB, JavaScript 224.59 kB. |
| `npm --prefix mobile run typecheck` | Passed. |
| `npx --prefix mobile expo config --type public` | Exited 0. |

`npm test` prints this line to stderr twice, on purpose, while it checks that a failed invitation is kept:

```text
Invitation email failed: SMTP delivery failed
```

The test database is `ems_test`. The application database `ems` was not wiped.

## API tests that passed

All 18 tests in these files passed:

| File | Tests |
|---|---|
| `backend/tests/auth.test.ts` | Same login error for an unknown email and a wrong password. Lockout after five failures. Refresh rotation, reuse detection, and logout. Web refresh cookie, and rejection of cookie plus body. Password change and reset invalidate sessions. `must_change_password` blocks normal routes, and login is rate limited. |
| `backend/tests/employees.test.ts` | HR can create an employee login but not an administrator. A failed invitation email is kept. The last administrator cannot be deactivated or demoted. Employee search is not executed as SQL. |
| `backend/tests/workforce.test.ts` | Inclusive leave length. HR cannot create a privileged account. The last administrator cannot be removed or demoted. One attendance row per day and the server late rule. Leave balance, overlap, and review rules. |
| `backend/tests/leaveAttendance.test.ts` | Inclusive calendar days, including weekends. Late and on-time attendance, leave blocking check-in, and restoring a cancelled balance. |
| `backend/tests/migrations.test.ts` | Schema is created, and migrate can be run twice. |
| `backend/tests/seed.test.ts` | Reference data and one administrator are created. A second seed does not duplicate the account or reset the password. |

## Web screenshots

Headless Chromium, driven by Playwright, signed in to the Vite app at `http://localhost:5173` with the API at `http://localhost:3000`. The signed-in user was the seeded administrator. The screenshots show only what that API returned: one active employee, no attendance yet, no leave requests, and the three seeded leave balances (21, 10, and 365 remaining days). Those balances are created when the dashboard reads the account. They were not typed into the page.

| Screen | File |
|---|---|
| Dashboard | [screenshots/web-dashboard.png](screenshots/web-dashboard.png) |
| Employee directory | [screenshots/web-employees.png](screenshots/web-employees.png) |
| Employee profile | [screenshots/web-employee-profile.png](screenshots/web-employee-profile.png) |

The first login required a password change, which is the product rule. After the screenshots, the original password hash and `must_change_password` flag were restored in the local database so `backend/.env` still matches the seed account. That restore is local only. It is not part of the application.

## Not performed

- No Android emulator, iOS simulator, or physical phone was available. There is no mobile screenshot.
- Attendance, leave approval, user management, and reports were not clicked through in the browser. The API tests cover those rules. The web production build and typecheck cover the client code.
- Mail was not sent to a real mailbox during the automated tests. The suite uses an in-memory recorder.
