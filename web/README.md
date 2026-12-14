# EMS web

React, TypeScript, and Vite client for the existing `/api/v1` API.

```bash
cp .env.example .env
npm install
npm run dev
```

The dev server is `http://localhost:5173`, which matches `WEB_ORIGIN` in the API `.env`. The browser keeps the refresh token in the httpOnly cookie set by the API. The access token stays in memory and is renewed with `POST /api/v1/auth/refresh`.

`VITE_API_URL` is the only frontend setting. Do not put the database password or JWT secret in this app.
