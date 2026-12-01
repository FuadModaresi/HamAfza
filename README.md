# هم‌افزا (Ham Afza)

Bilingual (Persian RTL / English LTR) rotating savings association (ROSCA / صندوق قرعه‌کشی) web application built with React 19, Vite 8, Express, and Node's built-in SQLite (`node:sqlite`).

## Tech Stack

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4 (`@tailwindcss/vite`), Motion (`motion/react`), Lucide icons
- **Backend:** Express (`server.ts` locally, `api/index.ts` on Vercel), TypeScript execution via `tsx`, `@google/genai`
- **Database:** PostgreSQL via `pg` (`POSTGRES_URL` / `DATABASE_URL` for Supabase/cloud deployments) with automatic local fallback to `node:sqlite` (`data/hamafza.db`)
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
| `POSTGRES_URL` / `DATABASE_URL` | Required on Vercel | Supabase/PostgreSQL pooled or direct connection string (`postgresql://...`). When unset locally, uses `data/hamafza.db`. |
| `SESSION_SECRET` | Recommended | HMAC secret for signing session cookies across serverless cold starts. |
| `GEMINI_API_KEY` | For AI Assistant | Server-side API key used by `POST /api/ai/chat` via `@google/genai`. |
| `APP_URL` | Recommended | Public base URL of the deployed application. |
| `PORT` | Optional | HTTP port for `server.ts` (defaults to `3000`). |
| `SUPER_ADMIN_PASSCODE` | Optional | Server-side passcode for the platform Super Admin console. When unset, a first-run passcode can be claimed once and persisted in the database. |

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
npx --yes tsx --test src/shared/roscaRules.test.ts src/shared/luckySpinRules.test.ts server/sqlTranslate.test.ts
```

## Project Structure

```text
├── api/
│   └── index.ts               # Vercel Node.js serverless function mounting Express /api/* routes
├── server.ts                  # Local Express entrypoint + Vite dev middleware / static serving
├── server/
│   ├── sqlTranslate.ts        # Pure SQL parameter & Postgres connection resolution helpers
│   ├── dbClient.ts            # Dual async PostgreSQL (Supabase) & SQLite adapter + auto schema bootstrap
│   ├── db.ts                  # Schema operations, scrypt password hashing, sessions, funds, draws, audit logs
│   ├── routes.ts              # REST API routes (/api/auth/*, /api/funds/*, /api/ai/chat, /api/super-admin/*)
│   └── ai.ts                  # Server-side streaming Gemini assistant integration
├── supabase/
│   └── schema.sql             # Reference PostgreSQL DDL (also auto-applied on first request)
├── src/
│   ├── App.tsx                # Root workspace, auth/role routing, fund selection, theme state
│   ├── index.css              # Tailwind v4 setup, 5 color theme tokens, glassmorphic backdrop styling
│   ├── lib/api.ts             # Typed frontend API client
│   ├── shared/                # Isomorphic types, i18n copy, themes, profile validation, ROSCA & Lucky Spin logic
│   └── components/            # Modular UI views (Auth, RoleSelect, TopBar, Overview, MembersPayments, Lottery, LuckySpin, Modals, SuperAdminConsole)
├── public/                    # Static assets (favicon, manifests)
├── vite.config.ts             # Vite + React + Tailwind v4 build config & asset copy plugin
└── vercel.json                # Vite build settings & /api/* serverless rewrites
```

## Architecture Notes

- **Authentication & Role Isolation:** Password authentication uses `scrypt` per-user salts and `HttpOnly`, `SameSite=None`, `Secure` session cookies (`hamafza_session`). After signing in, users choose their active session role (`admin` or `member`); fund admins only see funds they administer, and members join via unique single-use invite codes/links (`HAF-...`).
- **Database Persistence:** `server/dbClient.ts` automatically connects to PostgreSQL when `POSTGRES_URL` / `DATABASE_URL` is configured (or falls back to local `data/hamafza.db` SQLite) and auto-creates all tables (`users`, `sessions`, `funds`, `memberships`, `member_invites`, `contributions`, `draws`, `system_settings`, `super_admin_sessions`, and `admin_audit_logs`) on first request.
- **Cryptographic Draws:** Official period draws run on the server using `node:crypto` (`randomInt`) over eligible non-winning members and store a SHA-256 commitment digest (`proof_hash`).
- **Client-Side Lucky Spin:** The daily fun spinner wheel (`src/components/LuckySpinSection.tsx`) runs purely in the browser using `motion/react` and `localStorage` (`hamafza_lucky_spin_v1:<userId>`) with zero backend or financial impact.

## Deployment (Vercel + Supabase)

1. Connect the repository to Vercel (`vercel.json` builds static assets into `dist/` and rewrites `/api/*` to `api/index.ts`).
2. Add your Supabase **PostgreSQL Connection String** (`POSTGRES_URL` or `DATABASE_URL`, e.g. Supabase Transaction/Session Pooler URL) in Vercel **Settings -> Environment Variables** (plus optional `SESSION_SECRET`).
3. On the first `/api/*` request, `server/dbClient.ts` automatically creates the PostgreSQL tables in your raw Supabase database (or you can run `supabase/schema.sql` directly in the Supabase SQL Editor).

