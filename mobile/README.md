# EMS mobile

Expo, React Native, and TypeScript client for the same `/api/v1` API as the web app.

```bash
cp .env.example .env
npm install
npx expo start
```

Every request sends `X-Client: mobile`. The refresh token is stored with Expo SecureStore, not in source code.

Use `http://10.0.2.2:3000` for the Android emulator. A physical phone needs your computer's LAN address, and the API must allow that origin only for the web cookie client. The mobile app does not use cookies.
