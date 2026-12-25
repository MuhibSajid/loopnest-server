# LoopNest (Server)

REST API for the LoopNest waste collection and recycling platform.

- Live API: https://loopnest-server.vercel.app
- Client repository: https://github.com/MuhibSajid/loopnest-client

## Features

- Token-verified, role-based access for customer, operator and admin
- Pickup workflow: requested, approved, scheduled, collected, paid, completed
- SSLCommerz sandbox payments
- Notifications, statistics and a Gemini-powered recycling assistant

## Tech stack

Node.js, Express, TypeScript, MongoDB (Mongoose), Zod, SSLCommerz, Gemini API

## Run locally

```bash
git clone https://github.com/MuhibSajid/loopnest-server
cd loopnest-server
npm install
npm run dev
```

Create `.env`:

```
PORT=5000
MONGODB_URI=
CLIENT_URL=http://localhost:3000
AUTH_URL=http://localhost:3000
SSL_STORE_ID=
SSL_STORE_PASSWORD=
SSL_IS_LIVE=false
SERVER_URL=http://localhost:5000
GEMINI_API_KEY=
```

The client must be running for authentication.