# Employee Management System

University project. This repository currently contains the backend only. The React web app and the Expo mobile app are not part of this stage. Both clients will later call this same API. They never connect to MySQL themselves.

The stack is fixed:

- Node.js, Express, and TypeScript
- MySQL 8
- Email and password authentication
- bcrypt password hashes
- JWT access tokens and stored refresh tokens

Supabase, Firebase, MongoDB, and Google sign-in are not used.

## Current implementation status

Last checked on 14 December 2026. This repository contains the backend only.

| Area | Status |
|---|---|
| Configuration, MySQL 8 migrations, and connection pool | Done |
| Repeatable seed and first administrator | Done |
| Email/password login, refresh rotation, logout, invitation, and password recovery | Done |
| Roles, employees, departments, positions, attendance, leave, dashboard, and reports | Done |
| Automated tests against a real MySQL 8 database, plus API documentation | Done |
| React web application | Not started |
| Expo mobile application | Not started |

The last local verification of this backend was:

- `npm run typecheck` passed
- `npm --prefix backend run build` passed
- `npm test` passed: 18 tests in 6 files, using MySQL 8.0.46 and database `ems_test`

`backend/.env` is not part of git. Copy `backend/.env.example` and replace the placeholder JWT secret, administrator password, and SMTP password before a real deployment. The example database password and the test-only JWT in `backend/vitest.config.ts` are local defaults for setup and automated tests. They are not a production secret, and SMTP credentials are left blank in the example.

## What the API covers

- Login, logout, refresh-token rotation, password change, and email password reset
- Administrator-created accounts, with an invitation email sent after the account is saved
- Roles: administrator, HR manager, and employee
- Employees, departments, and positions
- Attendance, leave, a dashboard, and reports

Leave length is the inclusive calendar-day count, and weekends count. 1 May through 3 May is 3 days. A request that crosses into a new year is charged to the year of its start date.

## Requirements

- Node.js 22
- MySQL 8, either in Docker or installed natively
- Neither Docker nor XAMPP is required

## 1. Install dependencies

```bash
cd employee-management-system
npm install --prefix backend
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

If the API runs on another machine, replace `localhost` with that host. The API user must not be the MySQL root account.

## 3. Configure the API

```bash
cp backend/.env.example backend/.env
```

Change these before a real run:

- `JWT_ACCESS_SECRET`: at least 32 random characters. This stays on the server. Do not put it in the future web or mobile app.
- `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`: the first administrator. The password must be at least 12 characters and contain a letter and a number.
- `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, and `SMTP_FROM`: a real mailbox. Mailtrap or another SMTP inbox is suitable for marking. If mail cannot be sent, the account is still saved and an administrator can resend the invitation.

`backend/.env` is git-ignored.

## 4. Create the tables and the first administrator

```bash
npm run migrate
npm run seed
npm run db:verify
```

`migrate` can be run again. It skips files that already ran. `seed` can be run again. It does not reset the administrator password if that email already exists. The seeded administrator must change the password at first login. The API will not deactivate or demote the last active administrator.

## 5. Start and test

```bash
npm test
npm run dev
```

The API listens on the port in `.env`, normally 3000. A database check is available at `/api/v1/health`.

```bash
npm run typecheck
npm --prefix backend run build
npm start
```

Automated tests use the real `ems_test` MySQL database. They do not use a fake database. Email is replaced by an in-memory recorder so the tests can assert that a failed delivery keeps the invitation.

## Project layout

```text
backend/src/config          environment validation
backend/src/db              pool, migrations, seed, verification
backend/src/routes          HTTP paths
backend/src/services        business rules
backend/src/repositories    parameterised SQL only
backend/src/middleware      authentication, permissions, validation, errors
backend/migrations          ordered MySQL 8 schema files
backend/tests               integration tests
docs                        setup notes and the API reference
docker-compose.yml          optional MySQL 8
```

A route does not contain SQL. A repository does not decide whether leave can be approved. That split keeps the rules in one place.

More detail is in [docs/setup.md](docs/setup.md) and [docs/api.md](docs/api.md).
