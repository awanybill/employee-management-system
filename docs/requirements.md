# System requirements and installation

These steps match the committed examples in `backend/.env.example`, `web/.env.example`, and `mobile/.env.example`. Do not commit a filled-in `.env`. Those files are git-ignored.

## Requirements

| Requirement | Notes |
|---|---|
| Node.js 22 | Includes npm. The API, web app, and mobile app are TypeScript. |
| MySQL 8 | Native Server 8, or the optional Docker Compose file. Not XAMPP. Not MariaDB. |
| A terminal | Three terminals are used at the same time: API, web, and mobile. |
| Docker | Optional. Only if you choose Option A below. |
| Expo Go, or an Android or iOS simulator | Only for the phone app. The API and web app do not need it. |
| SMTP mailbox | Optional at first. Invitations are stored even when mail is not delivered. |

Not used, and not required: Supabase, Firebase, MongoDB, Google sign-in, PHP, or XAMPP.

Disk and memory are those of a normal Node.js and MySQL 8 development machine. The web dev server must stay on port **5173**. The API must stay on the origin configured as `WEB_ORIGIN`, which the example sets to `http://localhost:5173` for the web app and port **3000** for the API.

## 1. Install dependencies

From the repository root:

```bash
npm install --prefix backend
npm install --prefix web
npm install --prefix mobile
```

## 2. Start MySQL 8

### Option A: Docker Compose

```bash
docker compose up -d
```

The compose file starts `mysql:8.0`, creates the `ems` database and user `ems_user`, and publishes port 3306. `docker/mysql/init.sql` creates `ems_test` and grants `ems_user` access to it. That script runs only the first time the volume is created. Wait until the health check is passing before migrating.

The default password in Compose is `ems_password`, matching `backend/.env.example`. Override it with `DB_PASSWORD` and `MYSQL_ROOT_PASSWORD` in the shell environment if you change the example. The API password and the database user password must be the same value.

### Option B: Native MySQL 8

Install MySQL Community Server 8. Do not use XAMPP.

```sql
CREATE DATABASE ems CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE DATABASE ems_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER 'ems_user'@'localhost' IDENTIFIED BY 'ems_password';
GRANT ALL PRIVILEGES ON ems.* TO 'ems_user'@'localhost';
GRANT ALL PRIVILEGES ON ems_test.* TO 'ems_user'@'localhost';
FLUSH PRIVILEGES;
```

`backend/.env.example` connects to `127.0.0.1`, not the socket name `localhost`. MySQL treats those as different accounts. Also create the user for TCP:

```sql
CREATE USER 'ems_user'@'127.0.0.1' IDENTIFIED BY 'ems_password';
GRANT ALL PRIVILEGES ON ems.* TO 'ems_user'@'127.0.0.1';
GRANT ALL PRIVILEGES ON ems_test.* TO 'ems_user'@'127.0.0.1';
FLUSH PRIVILEGES;
```

Use a different password in a shared environment, and put that same password in `backend/.env`. The API user must not be the MySQL root account.

`ems` is the application database. `ems_test` is used only by `npm test`. The test setup refuses to run unless the database name ends in `_test`.

## 3. Configure the API

```bash
cp backend/.env.example backend/.env
```

Values that must be changed before a real demonstration:

| Variable | Rule |
|---|---|
| `JWT_ACCESS_SECRET` | At least 32 characters. Stays on the server. Do not put it in the web or mobile app. |
| `SEED_ADMIN_EMAIL` | Email of the first administrator. The example is `admin@example.com`. |
| `SEED_ADMIN_PASSWORD` | At least 12 characters, with a letter and a number. The example placeholder must be replaced. `npm run seed` refuses a shorter password. |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | A real mailbox if invitation mail must arrive. `SMTP_HOST` may be left as the example host while you are not sending mail. The account is still saved. |

Values that are already correct for a local demonstration and should stay aligned with each other:

| Variable | Local value | Why |
|---|---|---|
| `PORT` | `3000` | API listen port. |
| `DB_HOST` | `127.0.0.1` | TCP to MySQL. |
| `DB_PORT` | `3306` | |
| `DB_USER` | `ems_user` | Must match the MySQL account. |
| `DB_PASSWORD` | `ems_password` | Must match that account. Change both together. |
| `DB_NAME` | `ems` | Application database, not `ems_test`. |
| `WEB_ORIGIN` | `http://localhost:5173` | Browser origin allowed to send the refresh cookie. |
| `WEB_APP_URL` | `http://localhost:5173` | Link written into invitation and reset emails. |
| `JWT_ACCESS_EXPIRES_IN` | `15m` | Access token lifetime. |
| `REFRESH_TOKEN_DAYS` | `7` | |
| `BCRYPT_SALT_ROUNDS` | `12` | Must be at least 12 when `NODE_ENV` is `production`. Tests lower this themselves. |
| `COOKIE_SECURE` | `false` | Required for HTTP on localhost. Set `true` only behind HTTPS. |
| `WORK_START_TIME` | `09:00` | Late rule, in `APP_TIMEZONE`. |
| `LATE_GRACE_MINUTES` | `15` | 09:15 is still on time with these defaults. 09:16 is late. |
| `APP_TIMEZONE` | `UTC` in the example | Attendance "today" uses this zone. Set a campus zone such as `Africa/Nairobi` if that is the rule you want. Stored timestamps remain UTC. |

`SEED_ADMIN_FIRST_NAME` and `SEED_ADMIN_LAST_NAME` default to System Administrator.

## 4. Configure the clients

```bash
cp web/.env.example web/.env
cp mobile/.env.example mobile/.env
```

Each file has one public setting:

| File | Variable | Local value |
|---|---|---|
| `web/.env` | `VITE_API_URL` | `http://localhost:3000` |
| `mobile/.env` | `EXPO_PUBLIC_API_URL` | `http://localhost:3000` on a simulator that shares the host network |

An Android emulator must use `http://10.0.2.2:3000`. A physical phone must use the computer's LAN address, and the phone must be able to reach that address. The mobile app does not use the web cookie, so it does not need `WEB_ORIGIN` changed for a LAN address. Invitation links in email still use `WEB_APP_URL`.

Do not put `JWT_ACCESS_SECRET`, `DB_PASSWORD`, or SMTP passwords in either client.

## 5. Create the tables and the first administrator

```bash
npm run migrate
npm run seed
npm run db:verify
```

`migrate` applies `backend/migrations` in filename order and skips files already recorded in `schema_migrations`. `seed` inserts roles, permissions, leave types, the Administration department, the System Administrator position, and one administrator. Running it again does not reset that password. `db:verify` checks that the tables, three roles, and an active administrator exist. It exits with a failure if they do not.

## 6. Start the three applications

Terminal 1, API:

```bash
npm run dev
```

Open `http://localhost:3000/api/v1/health`. A healthy process reports that the database check succeeded.

Terminal 2, web:

```bash
npm run dev:web
```

Open `http://localhost:5173`. Do not move Vite to another port: the API accepts cookies only from `WEB_ORIGIN`.

Terminal 3, mobile, when you want the phone app:

```bash
npm run dev:mobile
```

Sign in on the web with `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. The app then requires a new password before the dashboard opens. After that change, the seed password no longer works, and `npm run seed` will not put it back.

## 7. Checks

```bash
npm test
npm run typecheck
npm run build:api
npm run build:web
npm --prefix mobile run typecheck
npx --prefix mobile expo config --type public
```

`npm test` uses `ems_test` and an in-memory mail recorder. It does not send email and it does not wipe `ems`.
