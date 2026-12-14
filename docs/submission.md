# Submission checklist and demonstration

Use this list before handing in the repository. Do not claim a browser or phone test that is not recorded in [testing-summary.md](testing-summary.md).

## Checklist

- [x] Backend: Express, TypeScript, MySQL 8 migrations, seed, and `/api/v1`
- [x] Web: React, TypeScript, and Vite, calling only `/api/v1`
- [x] Mobile: React Native, Expo, and TypeScript, with the refresh token in Expo SecureStore
- [x] Three roles only: administrator, HR manager, employee
- [x] Email and password auth. No Google sign-in, Firebase, Supabase, or MongoDB
- [x] `backend/.env`, `web/.env`, and `mobile/.env` are git-ignored. Examples are committed
- [x] [features.md](features.md), [requirements.md](requirements.md), [architecture.md](architecture.md), [testing.md](testing.md), and [testing-summary.md](testing-summary.md)
- [x] Architecture diagrams: system, roles, sessions, invitation, leave, attendance, and entity relationship
- [x] API tests: 18 passed on 14 December 2026
- [x] Backend, web, and mobile typechecks passed. API build and web production build passed
- [x] Web screenshots of the dashboard, employee directory, and employee profile, from a signed-in session
- [ ] Mobile screenshot. Not taken. No emulator or phone was available in the test environment

## Demonstration

Follow [requirements.md](requirements.md) once, on the machine you will present from. Then use three terminals.

### 1. Show the stack is running

Terminal 1:

```bash
npm run dev
```

Open `http://localhost:3000/api/v1/health`. Expect `"database":"up"`.

Terminal 2:

```bash
npm run dev:web
```

Open `http://localhost:5173`.

Terminal 3, only if you are also showing the phone:

```bash
npm run dev:mobile
```

Set `EXPO_PUBLIC_API_URL` before this. Use `http://10.0.2.2:3000` for an Android emulator, or the computer's LAN address for a physical phone.

### 2. Sign in as the administrator

1. Email: the value of `SEED_ADMIN_EMAIL` (the example is `admin@example.com`).
2. Password: the value of `SEED_ADMIN_PASSWORD` that you put in `backend/.env`.
3. The app asks for a new password before the dashboard opens. Choose 8 to 72 characters with a letter and a number. This signs you out. Sign in again with the new password.
4. `npm run seed` will not change that password afterwards.

### 3. Web walkthrough

Do these in order. Say which role you are signed in as.

1. **Dashboard.** Organisation cards and the department chart come from the API. With only the seeded administrator, active employees is 1. Attendance and leave charts say they are empty until you create those records. Leave balances show Annual 21, Sick 10, and Unpaid 365 after the dashboard has loaded them.
2. **Employees.** Search for `EMP` or `System`. Filter by the Administration department and by Active. Open System Administrator. Salary and contact fields are visible because an administrator may see sensitive fields. A colleague with the employee role would not see another person's salary.
3. **Departments and positions.** Show Administration and System Administrator. Add one department and one position if you want a second employee. Deactivate asks for confirmation. Nothing is hard-deleted.
4. **Add an employee.** Create a person in that department and position. Tick "Create a login" and choose the employee role. If SMTP is not configured, the account is still saved and the screen says the invitation was not delivered.
5. **Accounts.** This menu is administrator-only. Show the new account, then resend the invitation if mail failed. Do not deactivate the last administrator. The API rejects that.
6. **Attendance.** Check in. The status is Present or Late based on the server clock, `WORK_START_TIME`, and `LATE_GRACE_MINUTES`. Check out. A second check-in on the same day is rejected.
7. **Leave.** Submit a request that includes a weekend, for example a Friday through a Monday, and show that the day count includes the weekend. Approve it from an administrator or HR account that is not the requester. The requester cannot approve their own request.
8. **Reports.** Set the date range to include today and run the report. Headcount, attendance, and leave match the rows you just created.
9. **My profile.** Change the phone number and save it. Open Change password only if you are ready to sign in again.

### 4. HR manager and employee

Create an HR login only while signed in as the administrator. Sign out, accept the invitation or set the password from the token, and show that HR can add an employee but cannot open Accounts or assign the administrator role.

Sign in as a normal employee and show check-in, a leave request, and the directory. Organisation charts are hidden. Another person's salary is hidden.

### 5. Mobile, if a device is available

1. Sign in with an account that has already changed its password, or complete the forced change on the phone.
2. Home shows the same dashboard summary as the API, including organisation numbers only for administrator and HR.
3. Check in and check out.
4. Request leave by choosing a leave type, not by typing an id. Dates are `YYYY-MM-DD`.
5. Open Profile and confirm the refresh token is not visible. It is in Expo SecureStore.

### 6. What not to claim

- Do not say the phone was tested unless you ran the steps in section 5 on a device or emulator.
- Do not present the screenshots as a full click-through of attendance, leave approval, or reports. Those three images are the dashboard, the directory, and one profile.
- Do not show `backend/.env`, the JWT secret, or a database password.
