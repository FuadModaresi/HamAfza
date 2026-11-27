# هم‌افزا (Ham Afza) — Transparent Digital ROSCA Platform

Ham Afza is a Persian-first (full RTL with English LTR toggle), mobile-first web platform for managing traditional Iranian rotating savings associations (**صندوق قرعه‌کشی / ROSCA**).

## Key Capabilities

- **Bilingual RTL/LTR Experience**: Persian (Farsi) primary interface with `Vazirmatn` typography and Shamsi dates, plus instant switching to English (`Plus Jakarta Sans`).
- **Authentication & Multiple Funds**: Password registration/login (`scrypt` salted hashing + `HttpOnly` session cookies), plus one-click seeded demo accounts (`sara@hamafza.ir` as Fund Admin, `reza@hamafza.ir` as Member). Create or join multiple independent funds with custom contribution amount, cadence (monthly/weekly), start date, and capacity.
- **Invite Codes & Contribution Tracking**: Unique invite codes and shareable `?invite=` links. Members report period payments; fund admins verify receipts individually or in batch, updating pot collection progress in real time.
- **Cryptographically Fair Lottery**: Uses `crypto.randomInt` exclusively over members who have **not** won in the current cycle. Records each draw atomically with a timestamp, nonce, eligible pool snapshot, and SHA-256 verification digest in permanent history.
- **Built-in AI Assistant**: Powered server-side by `@google/genai` (`gemini-4-hydrogen`), grounded in live fund state to summarize contributions, list eligible members, and guide newcomers in Persian or English.

## Seeded Demo Data

On first launch, SQLite (`data/hamafza.db`) automatically seeds:
1. **صندوق خانوادگی بهار** (`BAHAR-2026`): 6 members, 5,000,000 Toman monthly, 2 historical draws recorded, Period 3 active.
2. **صندوق همکاران فناوری** (`TECH-405`): 4 of 5 members joined (1 open slot for testing invite joins), 2,500,000 Toman weekly.

## Local Development & Verification

```bash
npm install
npm run dev
```

Run unit tests for ROSCA rules:

```bash
npx --yes tsx --test src/shared/roscaRules.test.ts
```

Type-check and build for production:

```bash
npm run lint
npm run build
npm start
```

## Environment Variables

Configure these in `.env` or your hosting provider's Secrets panel (see `.env.example`):
- `GEMINI_API_KEY`: Required on the server for the AI Assistant (`/api/ai/chat`).
- `APP_URL`: Public application URL.
- `SESSION_SECRET` (optional): Secret used for HMAC session token hashing (falls back to a runtime random 256-bit key if omitted).
