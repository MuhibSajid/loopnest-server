# ♻️ LoopNest (Server)

REST API for the LoopNest waste collection and recycling platform.

| | Link |
|---|---|
| Live API | https://loopnest-server.vercel.app |
| Live site | https://loopnest-client.vercel.app |
| Client repository | https://github.com/MuhibSajid/loopnest-client |

## Features

- JWT verification with role-based access (customer, operator, admin)
- Controlled pickup status workflow
- SSLCommerz payments with server-side validation
- Notifications and statistics
- Gemini-powered recycling assistant with per-IP rate limiting

## Tech stack

Node.js, Express 5, TypeScript, MongoDB (Mongoose), Zod, jose, Helmet, CORS, Morgan

## Request workflow

```
REQUESTED → APPROVED → SCHEDULED → COLLECTED → AWAITING_PAYMENT → PAID → COMPLETED
```

- A request can be `REJECTED` while requested, approved or scheduled.
- A request can move to `CANCELLED` from requested, approved or scheduled.

## Getting started

### Prerequisites

- Node.js 20.19 or later
- MongoDB database (shared with the client)
- [LoopNest client](https://github.com/MuhibSajid/loopnest-client) running (handles login and issues tokens)

### Installation

```bash
git clone https://github.com/MuhibSajid/loopnest-server.git
cd loopnest-server
npm install
```

### Environment variables

Create `.env` in the project root:

```env
PORT=5000
MONGODB_URI=
CLIENT_URL=http://localhost:3000
AUTH_URL=http://localhost:3000
SERVER_URL=http://localhost:5000
SSL_STORE_ID=
SSL_STORE_PASSWORD=
SSL_IS_LIVE=false
GEMINI_API_KEY=
# Optional
GEMINI_MODEL=
```

`AUTH_URL` must match the client's `BETTER_AUTH_URL`.

### Run

```bash
npm run dev
```

For production:

```bash
npm run build
npm start
```

## Authentication

Protected routes need this header:

```
Authorization: Bearer <token>
```

The role and active status are read from the database on each request, so changes take effect immediately.

## API reference

All paths below start with `/api`.

### Public

| Method | Endpoint | Description |
|---|---|---|
| GET | `/health` | Health check |
| GET | `/categories`, `/categories/:id` | Active waste categories |
| GET | `/areas` | Active service areas |
| POST | `/ai/chat` | Recycling assistant (10 messages per minute per IP, per instance) |

### Any logged-in user

| Method | Endpoint | Description |
|---|---|---|
| GET, PATCH | `/profile` | View or update profile |
| GET | `/notifications` | List notifications |
| PATCH | `/notifications/:id/read` | Mark one as read |
| PATCH | `/notifications/read-all` | Mark all as read |
| GET | `/stats` | Dashboard statistics |

### Customer

| Method | Endpoint | Description |
|---|---|---|
| POST | `/requests` | Create a pickup request |
| GET | `/requests/my`, `/requests/my/:id` | Own requests |
| PATCH | `/requests/my/:id/cancel` | Cancel a request |
| POST | `/requests/my/:id/pay` | Start a payment |
| GET | `/payments/my` | Payment history |

### Operator

| Method | Endpoint | Description |
|---|---|---|
| GET | `/operator/requests`, `/operator/requests/:id` | Assigned requests |
| PATCH | `/operator/requests/:id/schedule` | Schedule a pickup |
| PATCH | `/operator/requests/:id/collect` | Record collection |
| PATCH | `/operator/requests/:id/request-payment` | Send a collected request for payment |
| PATCH | `/operator/requests/:id/recycle` | Record recycling |
| GET | `/operator/recycling-centers` | List recycling centers |

### Admin

| Method | Endpoint | Description |
|---|---|---|
| GET | `/admin/requests`, `/admin/requests/:id` | All requests |
| PATCH | `/admin/requests/:id/cancel` | Cancel before collection |
| PATCH | `/admin/requests/:id/reject` | Reject |
| PATCH | `/admin/requests/:id/assign` | Assign an operator (approves a new request) |
| GET, POST | `/admin/categories`, `/admin/areas` | List or create |
| GET, PATCH, DELETE | `/admin/categories/:id`, `/admin/areas/:id` | View, update or delete |
| GET | `/admin/operators`, `/admin/operators/:id` | View operators |
| PATCH, DELETE | `/admin/operators/:id` | Update or delete |
| GET, POST | `/admin/recycling-centers` | List or create |
| PATCH, DELETE | `/admin/recycling-centers/:id` | Update or delete |

Operator accounts are created by the client app, because Better Auth handles password hashing.

### Payment callbacks (called by SSLCommerz)

`POST /payments/success`, `/payments/fail`, `/payments/cancel`, `/payments/ipn`

## Project structure

```
src/
  config/        Database connection
  controllers/   Route handlers
  middlewares/   Auth and error handling
  models/        Mongoose models
  routes/        API routes
  utils/         Helpers
  validators/    Zod schemas
  server.ts      Entry point
```