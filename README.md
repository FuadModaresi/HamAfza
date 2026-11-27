# هم‌افزا (Ham Afza)

Bilingual (Persian RTL / English LTR) rotating savings association (ROSCA / صندوق قرعه‌کشی) web application built with React 19, Vite 8, Express, and Node's built-in SQLite (`node:sqlite`).

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Motion (`motion/react`), Lucide icons
- **Backend:** Express (`server.ts`), TypeScript execution via `tsx`, `@google/genai` (streaming AI assistant)
- **Database:** Built-in `node:sqlite` (`DatabaseSync`) stored on disk at `data/hamafza.db` (WAL mode + foreign keys)
- **Testing:** Node built-in test runner (`node:test`) executed with `tsx`

## Prerequisites

- **Node.js `>= 22.13.0`** (required for `node:sqlite` `DatabaseSync`)
- **npm** (or compatible package manager)

## Local Setup

1. Install dependencies:

```bash
npm install
```

2. Create your local `.env` file from `.env.example` and set required secrets:

```bash
cp .env.example .env
```

3. Start the development server (Express API + Vite middleware on port `3000`):

```bash
npm run dev
```

The server listens on `http://localhost:3000` (or `process.env.PORT` if set).

## Environment Variables

| Variable | Required | Description |
| --- | --- | --- |
| `GEMINI_API_KEY` | For AI Assistant | Server-side API key used by `POST /api/ai/chat` via `@google/genai`. |
| `APP_URL` | Recommended | Public base URL of the deployed application. |
| `PORT` | Optional | HTTP port for `server.ts` (defaults to `3000`). |
| `SUPER_ADMIN_PASSCODE` | Optional | Server-side passcode for the platform Super Admin console. When unset, a first-run passcode can be claimed once and persisted in SQLite. |

## Scripts

| Command | Purpose |
| --- | --- |
| `npm run dev` | Run `server.ts` with Vite dev middleware on port `3000`. |
| `npm run build` | Bundle the React frontend into `dist/` and copy `src/assets/`. |
| `npm start` | Start `server.ts` (set `NODE_ENV=production` to serve static files from `dist/`). |
| `npm run lint` | Run TypeScript type-checking (`tsc --noEmit`). |
| `npm run clean` | Remove `dist/` and compiled artifacts. |

## Tests

Run all unit tests for ROSCA rules, validation helpers, theme/profile utilities, and client-side Lucky Spin math:

```bash
npx --yes tsx --test src/shared/roscaRules.test.ts src/shared/luckySpinRules.test.ts
```

## Project Structure

```text
├── server.ts                  # Express entrypoint + Vite dev middleware / production static serving
├── server/
│   ├── db.ts                  # SQLite schema, scrypt password hashing, sessions, funds, draws, audit logs
│   ├── routes.ts              # REST API routes (/api/auth/*, /api/funds/*, /api/ai/chat, /api/super-admin/*)
│   └── ai.ts                  # Server-side streaming Gemini assistant integration
├── src/
│   ├── App.tsx                # Root workspace, auth/role routing, fund selection, theme state
│   ├── index.css              # Tailwind v4 setup, 5 color theme tokens, glassmorphic backdrop styling
│   ├── lib/api.ts             # Typed frontend API client
│   ├── shared/                # Isomorphic types, i18n copy, themes, profile validation, ROSCA & Lucky Spin logic
│   └── components/            # Modular UI views (Auth, RoleSelect, TopBar, Overview, MembersPayments, Lottery, LuckySpin, Assistant, Modals, SuperAdminConsole)
├── public/                    # Static assets (favicon, manifests)
├── vite.config.ts             # Vite + React + Tailwind v4 build config & asset copy plugin
└── vercel.json                # Explicit Vite framework configuration for static frontend builds
```

## Architecture Notes

- **Authentication & Role Isolation:** Password authentication uses `scrypt` per-user salts and `HttpOnly`, `SameSite=None`, `Secure` session cookies (`hamafza_session`). After signing in, users choose their active session role (`admin` or `member`); fund admins only see funds they administer, and members join via unique single-use invite codes/links (`HAF-...`).
- **Database Persistence:** `server/db.ts` initializes `data/hamafza.db` automatically on startup with tables for `users`, `sessions`, `funds`, `memberships`, `member_invites`, `contributions`, `draws`, `system_settings`, `super_admin_sessions`, and `admin_audit_logs`. No sample users or sample funds are seeded.
- **Cryptographic Draws:** Official period draws run on the server using `node:crypto` (`randomInt`) over eligible non-winning members and store a SHA-256 commitment digest (`proof_hash`).
- **Client-Side Lucky Spin:** The daily fun spinner wheel (`src/components/LuckySpinSection.tsx`) runs purely in the browser using `motion/react` and `localStorage` (`hamafza_lucky_spin_v1:<userId>`) with zero backend or financial impact.

## Production Deployment

Build the frontend and start the Node.js server with persistent disk storage for `data/hamafza.db`:

```bash
npm run build
NODE_ENV=production npm start
```

Because backend API routes (`/api/*`) and SQLite persistence (`data/hamafza.db`) run inside `server.ts`, deploy full-stack instances to a persistent Node.js host (such as Cloud Run, Railway, Render, or a VPS with a mounted volume for `data/`).
