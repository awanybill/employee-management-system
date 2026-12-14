# Employee Management System

Final Semester project. One MySQL 8 database, one Express API, a React web app, and an Expo mobile app. The clients call `/api/v1` only. They never connect to MySQL, and they do not contain the JWT secret or database password.

The stack is fixed:

- Web: React, TypeScript, and Vite
- Mobile: React Native, Expo, and TypeScript
- API: Node.js, Express, and TypeScript
- Database: MySQL 8
- Auth: email and password, bcrypt, JWT access tokens, stored refresh tokens

Supabase, Firebase, MongoDB, and Google sign-in are not used.

## Current implementation status

Checked on 14 December 2026 for submission. The full record is [docs/testing-summary.md](docs/testing-summary.md).

| Check | Result |
|---|---|
| API tests against MySQL 8 (`npm test`) | 18 passed, 6 files, 9.6 seconds. The suite prints `Invitation email failed: SMTP delivery failed` when it asserts a failed invitation. |
| `npm run typecheck` | Passed for the API, the React web app, and the Expo mobile app. |
| API build and web production build | Passed. |
| `npx --prefix mobile expo config --type public` | Exited 0. |
| Signed-in web screenshots | Captured: dashboard, employee directory, and employee profile. See [docs/screenshots](docs/screenshots). |
| Phone or emulator | Not run. No mobile screenshot. |

The web dashboard, employee directory, attendance, and leave screens use the existing `/api/v1` responses. Organisation charts are shown only when the signed-in role has `reports.view`. Empty report arrays stay empty. The mobile app uses the same API and stores the refresh token in Expo SecureStore.

## The three applications

| Application | Where | What it does |
|---|---|---|
| API | `backend/` | Express and TypeScript. MySQL 8 migrations, seed, auth, employees, departments, positions, attendance, leave, dashboard, and reports. Clients call `/api/v1` only. |
| Web | `web/` | React, TypeScript, and Vite on port 5173. Sign-in, invitation and password reset, dashboard, directory, organisation structure, attendance, leave, accounts, reports, and profile. The refresh token stays in an httpOnly cookie. |
| Mobile | `mobile/` | React Native, Expo, and TypeScript. Sign-in, invitation or reset, home, attendance, leave, and profile. Every request sends `X-Client: mobile`. The refresh token is in Expo SecureStore. |

A route does not contain SQL. A repository does not decide whether leave can be approved. Modules and the three roles are listed in [docs/features.md](docs/features.md).

## What the API covers

- Login, logout, refresh-token rotation, password change, and email password reset
- Administrator-created accounts, with an invitation email sent after the account is saved
- Roles: administrator, HR manager, and employee
- Employees, departments, and positions
- Attendance, leave, a dashboard, and reports

Leave length is the inclusive calendar-day count, and weekends count. 1 May through 3 May is 3 days. A request that crosses into a new year is charged to the year of its start date.

The web app stores the refresh token in the API's httpOnly cookie. It does not put that token in JavaScript. The mobile app sends `X-Client: mobile` and stores the refresh token with Expo SecureStore.

## Requirements

- Node.js 22
- MySQL 8, either in Docker or installed natively
- Neither Docker nor XAMPP is required
- For the phone app: Expo Go, or an Android/iOS simulator

## 1. Install dependencies

```bash
cd employee-management-system
npm install --prefix backend
npm install --prefix web
npm install --prefix mobile
```

## 2. Choose how to run MySQL 8

### Option A: Docker Compose

Docker is optional.

```bash
docker compose up -d
```

This starts MySQL 8.0, creates the `ems` database, and creates `ems_user` with the password in `.env`. The first-run script also creates the `ems_test` database used by automated tests. Wait until the health check is passing before migrating.

### Option B: Native MySQL 8, without Docker and without XAMPP

Install MySQL Server 8 from the vendor or your operating system. Do not install XAMPP for this project.

Ubuntu or Debian:

```bash
sudo apt update
sudo apt install -y mysql-server
sudo systemctl enable --now mysql
sudo mysql
```

macOS with Homebrew:

```bash
brew install mysql@8.0
brew services start mysql@8.0
mysql -u root
```

Windows: install MySQL Community Server 8 from the official MySQL installer, then open the MySQL command line as an administrator. Do not use XAMPP's MySQL.

In the MySQL client, create the application user. Use a different password in a shared environment, and put that same password in `backend/.env`.

```sql
CREATE DATABASE ems CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE ems_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ems_user'@'localhost' IDENTIFIED BY 'ems_password';
GRANT ALL PRIVILEGES ON ems.* TO 'ems_user'@'localhost';
GRANT ALL PRIVILEGES ON ems_test.* TO 'ems_user'@'localhost';
FLUSH PRIVILEGES;
```

If the API connects through `127.0.0.1`, also create `'ems_user'@'127.0.0.1'` with the same grants. The API user must not be the MySQL root account.

## 3. Configure the API

```bash
cp backend/.env.example backend/.env
```

Change these before a real run:

- `JWT_ACCESS_SECRET`: at least 32 random characters. This stays on the server. Do not put it in the web or mobile app.
- `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`: the first administrator. The password must be at least 12 characters and contain a letter and a number.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`: a real mailbox. If mail cannot be sent, the account is still saved and an administrator can resend the invitation.
- `WEB_ORIGIN` and `WEB_APP_URL`: `http://localhost:5173` while the Vite app is in development.

`backend/.env` is git-ignored.

## 4. Create the tables and the first administrator

```bash
npm run migrate
npm run seed
npm run db:verify
```

`migrate` can be run again. It skips files that already ran. `seed` can be run again. It does not reset the administrator password if that email already exists. The seeded administrator must change the password at first login. The API will not deactivate or demote the last active administrator.

## 5. Start the API, the web app, and the mobile app

Use three terminals.

```bash
npm run dev
```

The API listens on port 3000. A database check is at `http://localhost:3000/api/v1/health`.

```bash
cp web/.env.example web/.env
npm run dev:web
```

Open `http://localhost:5173`. Sign in with the seeded administrator, then set a new password when asked.

```bash
cp mobile/.env.example mobile/.env
npm run dev:mobile
```

`EXPO_PUBLIC_API_URL` is the only mobile setting. An Android emulator should use `http://10.0.2.2:3000`. A physical phone should use your computer's LAN address. The phone and the API must be on a network that can reach that address.

## 6. Checks

```bash
npm test
npm run typecheck
npm run build:api
npm run build:web
npm --prefix mobile run typecheck
npx --prefix mobile expo config --type public
```

Automated API tests use the real `ems_test` MySQL database. Email is replaced by an in-memory recorder so a failed delivery can be asserted. The web production build writes `web/dist`, which is git-ignored.

## Project layout

```text
backend/src                 Express API
backend/migrations          ordered MySQL 8 schema files
backend/tests               API integration tests
web/src                     React + Vite client
mobile/                     Expo client
docs                        setup, architecture, features, tests
docker-compose.yml          optional MySQL 8
```

Installation detail is in [docs/requirements.md](docs/requirements.md) and [docs/setup.md](docs/setup.md). Also see [docs/architecture.md](docs/architecture.md), [docs/features.md](docs/features.md), [docs/api.md](docs/api.md), [docs/testing.md](docs/testing.md), [docs/testing-summary.md](docs/testing-summary.md), [docs/submission.md](docs/submission.md), [web/README.md](web/README.md), and [mobile/README.md](mobile/README.md). The architecture document includes the system, entity-relationship, use-case, session, invitation, leave, and attendance diagrams.

Signed-in web screenshots from 14 December 2026:

![Dashboard](docs/screenshots/web-dashboard.png)

![Employee directory](docs/screenshots/web-employees.png)

![Employee profile](docs/screenshots/web-employee-profile.png)
