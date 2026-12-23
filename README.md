<div align="center">

<img src="docs/logo.svg" width="84" height="84" alt="Public Bid Board logo" />

# Public Bid Board

### Every public dollar, out in the open.

**The free, open-source, self-hosted bid board for cities, counties, transit agencies and school districts.**<br/>
Publish solicitations. Let vendors find, follow and bid on them. Keep sealed bids sealed until the official opening.

<br/>

[![License: MIT](https://img.shields.io/badge/license-MIT-0f9f86)](LICENSE)
![TypeScript](https://img.shields.io/badge/TypeScript-strict-3178c6?logo=typescript&logoColor=white)
![React](https://img.shields.io/badge/React-18-149eca?logo=react&logoColor=white)
![Express](https://img.shields.io/badge/Express-API-000000?logo=express&logoColor=white)
![PostgreSQL](https://img.shields.io/badge/PostgreSQL-16-4169e1?logo=postgresql&logoColor=white)
![Docker](https://img.shields.io/badge/Docker-one_command-2496ed?logo=docker&logoColor=white)
![Self-hosted](https://img.shields.io/badge/self--hosted-your_data_stays_yours-0f9f86)

<br/>

<img src="docs/demo.gif" alt="Demo: searching the bid board, opening a solicitation with a live countdown, the command palette, bid tabulation, the buyer dashboard and sealing a vendor bid" width="900" />

<sub>Search → live countdown → <kbd>Ctrl</kbd> <kbd>K</kbd> → bid tabulation → buyer command center → sealing a bid. Recorded straight from the app with <code>npm run demo:gif</code>.</sub>

</div>

<br/>

## Why this exists

Public procurement runs on public money, but the portals that publish it are often closed, paywalled, or built for the agency's back office instead of the people bidding. Small and local vendors pay subscription fees just to _see_ opportunities their taxes helped fund.

**Public Bid Board flips that.** It's free to run, free to use, and designed from the first pixel for three people:

| 🏛️ The public                                                                      | 🧰 The vendor                                                                                                     | 📋 The buyer                                                                           |
| :--------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------- |
| Browse every open bid, every award and every bid tab with no login and no paywall. | Get matched by commodity code, follow bids, get every addendum, and submit sealed bids with a verifiable receipt. | One command center for what's closing, what's sealed, and what needs a decision today. |

<br/>

## What it feels like

<table>
  <tr>
    <td width="50%">
      <img src="docs/screens/02-board.png" alt="Bid board with search, facet chips and live countdown cards" />
      <p><b>⚡ Instant search with live facets.</b> Search by title, agency, number or NIGP/NAICS code. Results update as you type, filters live in the URL, and every card carries a ticking deadline with an urgency bar.</p>
    </td>
    <td width="50%">
      <img src="docs/screens/04-detail.png" alt="Solicitation detail with live countdown and sealed bid vault" />
      <p><b>⏱️ A countdown you can feel.</b> Every solicitation counts down to the second, turning amber at 3 days and red under 24 hours. The sealed-bid vault shows <i>how many</i> bids are in, never <i>what's</i> in them.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screens/06-tabulation.png" alt="Bid tabulation table with inline bars" />
      <p><b>📊 Bid tabs anyone can read.</b> After award, every bid is published side by side, sorted low to high, with responsiveness, business classifications and the winner called out in words and icons, never color alone.</p>
    </td>
    <td width="50%">
      <img src="docs/screens/07-buyer.png" alt="Buyer dashboard with deadline radar and pipeline" />
      <p><b>🛰️ Buyer command center.</b> KPIs, a 30-day deadline radar, a pipeline from <i>Open</i> to <i>Awarded</i>, and a live activity feed. Bids awaiting their official opening get flagged at the top.</p>
    </td>
  </tr>
  <tr>
    <td width="50%">
      <img src="docs/screens/05-palette.png" alt="Command palette" />
      <p><b>⌨️ Keyboard-first.</b> <kbd>Ctrl</kbd> <kbd>K</kbd> jumps to any bid, page or action. <kbd>/</kbd> focuses search. <kbd>Esc</kbd> backs out. Nobody should need a mouse to find a contract.</p>
    </td>
    <td width="50%">
      <img src="docs/screens/09-sealed.png" alt="Vendor portal with a sealed bid receipt" />
      <p><b>🔏 Seal it and get proof.</b> Drop your bid files and your browser fingerprints each with SHA-256 before it leaves your machine. The server checks that hash, then encrypts the file with its own AES-256 key the moment it arrives. Nobody, the buyer included, can read it before the official opening.</p>
    </td>
  </tr>
</table>

### The details that make it feel finished

- 🌗 **Light and dark themes** that follow your OS, remembered per device, with no flash on load
- 🎞️ **View Transitions** so pages morph instead of blink, and everything calms down under `prefers-reduced-motion`
- ♿ **Built toward WCAG 2.1 AA:** skip link, visible focus rings, real buttons and landmarks, `aria-live` results, and status always shown with an icon and words
- 🔔 **Follow any bid** in one click and get every addendum and Q&A answer, saved to your account
- 🧭 **Shareable URLs** for every filter, sort and solicitation
- 💀 **Skeletons, not spinners.** Filters keep the previous results on screen while new ones load
- 🔐 **Real accounts:** argon2 passwords, server-side sessions in httpOnly cookies, vendor / buyer / admin roles, and agency-scoped workspaces
- 🧾 **Append-only audit log:** logins, bid sealing, the bid opening, every bid-file download and every publish are recorded with user, IP and UTC time, and Postgres triggers reject any update or delete
- ⏱️ **Cutoffs on the server's clock:** uploads are refused after the deadline (an upload already under way gets a short grace window), and countdowns sync to server time so a fast laptop clock can't mislead a vendor
- 📈 **Charts held to a validated dataviz palette:** single-hue bars, reserved status colors, and the table doubles as the chart's accessible view

<br/>

## Quick start

Needs Node 20+ and Docker (for Postgres and S3-compatible storage). About two minutes:

```bash
git clone https://github.com/jraines442/cc3-bboard.git && cd cc3-bboard
npm install
cp .env.example .env          # set SEED_DEMO_PASSWORD (12+ characters) and BID_ENCRYPTION_KEY:
node -e "console.log(crypto.randomBytes(32).toString('base64'))"
docker compose up -d postgres redis storage
npm run db:generate && npm run db:deploy && npm run db:seed
npm run dev
```

Open **<http://localhost:8173>**. The seed loads a realistic, fictional dataset (four agencies, 48 vendors, thirteen solicitations with documents, addenda, Q&A, plan holders and bid tabs), with every date relative to seed time so countdowns are live.

**Demo accounts** (password is your `SEED_DEMO_PASSWORD`):

| Account                      | Role         | Sees                                                                                                                        |
| :--------------------------- | :----------- | :-------------------------------------------------------------------------------------------------------------------------- |
| `vendor@bluewater.example`   | Vendor       | Vendor portal, follows, plan-holder downloads, and sealed bids on any open solicitation                                     |
| `buyer@harbor-point.example` | Buyer        | City of Harbor Point workspace: draft, publish, open bids and publish bid tabs (HP-FAC-2026-030 is waiting for its opening) |
| `admin@harbor-point.example` | Agency admin | Same workspace with admin rights                                                                                            |

Vendors can also register themselves from the sign-in page.

| Service    | URL                                 |
| :--------- | :---------------------------------- |
| Web app    | <http://localhost:8173>             |
| API health | <http://localhost:3000/health>      |
| Postgres   | `localhost:15432`                   |
| S3 storage | <http://localhost:8333> (SeaweedFS) |

Ports come from `.env` (`API_PORT`, `WEB_PORT`, `POSTGRES_PORT`, `S3_PORT`). Nothing is hardcoded across files. Postgres listens on 15432 so it never collides with a local Postgres on 5432, and the web app uses 8173 because Windows often reserves ports around 5173.

> **Guard `BID_ENCRYPTION_KEY`.** It wraps the key of every sealed bid file. Keep it out of git, back it up somewhere safe, and never change it while bids are sealed: without it, sealed bids can't be opened. In production, point the `S3_*` variables at AWS S3, Cloudflare R2, Backblaze B2 or any S3-compatible store.

<br/>

## How it's built

```mermaid
flowchart LR
  subgraph Browser
    W[React 18 + Vite<br/>apps/web]
  end
  subgraph Server
    A[Express API<br/>apps/api]
    C[(Shared types<br/>packages/contracts)]
  end
  subgraph Data
    P[(PostgreSQL<br/>Prisma schema)]
    R[(Redis<br/>BullMQ alerts)]
    M[(S3 / SeaweedFS<br/>encrypted bid files)]
  end
  W -- /api via Vite proxy --> A
  W -. import type .-> C
  A -. import type .-> C
  A --> P
  A --> R
  A --> M
```

| Path                      | What lives there                                                                                              |
| :------------------------ | :------------------------------------------------------------------------------------------------------------ |
| `apps/web`                | React UI: bid board, solicitation detail, buyer dashboard, vendor portal, command palette                     |
| `apps/api`                | Express API: Zod validation, sessions and RBAC, rate limiting, audit log; Vitest + Supertest suite in `test/` |
| `packages/contracts`      | Type-only API contracts shared by web and API, one source of truth for the wire format                        |
| `packages/database`       | Prisma schema, migrations (with the audit-log immutability triggers) and the demo seed                        |
| `scripts/record-demo.mjs` | Drives a real browser through the app and encodes the README GIF                                              |

**API**

| Endpoint                                                                  | Access       | Returns                                                           |
| :------------------------------------------------------------------------ | :----------- | :---------------------------------------------------------------- |
| `GET /api/solicitations?q=&status=&type=&department=&code=&sort=`         | Public       | Filtered list plus facet counts                                   |
| `GET /api/solicitations/:id`                                              | Public       | Full detail: scope, timeline, documents, addenda, Q&A, tabulation |
| `GET /api/stats` · `/api/activity` · `/api/commodity-codes`               | Public       | Board totals, public activity feed, code list                     |
| `GET /api/auth/me` · `POST /api/auth/login` · `register` · `logout`       | Public       | Session user; sign in, vendor sign-up, sign out                   |
| `POST /api/solicitations/:id/documents/:documentId/access`                | Vendor       | Records the vendor as a plan holder (audited)                     |
| `GET /api/vendor/portal`                                                  | Vendor       | Profile, commodity-code matches and bid receipts                  |
| `GET /api/me/follows`                                                     | Signed in    | IDs of the solicitations you follow                               |
| `PUT` / `DELETE /api/solicitations/:id/follow`                            | Signed in    | Follow or unfollow                                                |
| `GET` / `POST /api/agency/solicitations`                                  | Buyer, admin | Your agency's solicitations; create a draft                       |
| `POST /api/agency/solicitations/:id/publish`                              | Buyer, admin | Publish a draft to the public board (audited)                     |
| `GET /api/solicitations/:id/bid`                                          | Vendor       | Your sealed bid: status, receipt, file fingerprints               |
| `POST /api/solicitations/:id/bid/files`                                   | Vendor       | Seal one file: raw body plus `X-File-Name` and `X-Content-SHA256` |
| `DELETE /api/solicitations/:id/bid/files/:fileId` · `POST …/bid/withdraw` | Vendor       | Remove a file or withdraw, before the deadline only               |
| `GET /api/agency/solicitations/:id/bids`                                  | Buyer, admin | Sealed count before the opening; bids and files after it          |
| `POST /api/agency/solicitations/:id/open`                                 | Buyer, admin | The official bid opening: once, after the deadline, public record |
| `GET /api/agency/bids/:submissionId/files/:fileId`                        | Buyer, admin | Decrypts and streams one opened file (audited)                    |
| `PUT /api/agency/solicitations/:id/tabulation`                            | Buyer, admin | Save bid amounts and responsiveness; publish the public bid tab   |
| `GET /api/time`                                                           | Public       | Server time, for countdown clock sync                             |

Non-GET requests must come from `WEB_ORIGIN`, and sign-in and registration have their own stricter rate limit.

**How sealing works.** Each file is streamed through the API, hashed and encrypted with AES-256-GCM under a fresh data key; only ciphertext reaches storage. The data key is wrapped by `BID_ENCRYPTION_KEY` and stored with the file's record, and both layers are bound to the object's key, so a file can't be swapped between bids. A single altered byte fails decryption. Files are decrypted only after the official opening, and every download is logged.

<br/>

## Scripts

| Command                               | Does                                                                                                                   |
| :------------------------------------ | :--------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                         | API and web app together, with hot reload                                                                              |
| `npm run build`                       | Production build of both apps                                                                                          |
| `npm run lint` / `lint:fix`           | ESLint: strict typescript-eslint, React hooks, fast-refresh rules                                                      |
| `npm run format` / `format:check`     | Prettier                                                                                                               |
| `npm run typecheck`                   | `tsc` across both apps and the database package from a shared strict base config                                       |
| `npm test`                            | API tests against a throwaway `<db>_test` database that is dropped, migrated and seeded on every run                   |
| `npm run db:migrate` / `db:deploy`    | Create a migration in development / apply pending migrations                                                           |
| `npm run db:seed` / `db:reset`        | Load the demo dataset / drop everything and re-seed (destructive)                                                      |
| `npm run db:studio`                   | Prisma Studio                                                                                                          |
| `npm run demo:gif`                    | Re-records `docs/demo.gif` (add `-- --shots` for PNG stills). Needs `npm run dev` running and Edge or Chrome installed |
| `npm run db:validate` / `db:generate` | Prisma schema check and client generation                                                                              |

<br/>

## Roadmap

Honest status: **accounts, roles, sealed bids, the bid opening and the audit trail are real.** Award decisions are next, and solicitation documents record plan holders but don't serve files yet (seeded documents have no stored files).

- [x] **Phase 1:** workspaces, Docker stack, normalized Prisma schema
- [x] **Phase 3 preview:** public bid board, solicitation detail, buyer dashboard, vendor portal, command palette, theming
- [x] **Phase 2 foundation:** Prisma migrations and seed, Postgres-backed API, auth with server sessions, RBAC, rate limiting, append-only audit log, API test suite
- [x] **Sealed-bid engine:** encrypted uploads to S3-compatible storage, server-enforced cutoffs, an audited one-time official opening, decrypting downloads, and published bid tabs
- [ ] **Award:** notice of intent, award amount and winning vendor, solicitation moves to Awarded
- [ ] **Document storage:** buyer uploads for solicitation documents and addenda, served to plan holders
- [ ] **Alerts:** BullMQ commodity-code matching, with instant and daily-digest email
- [ ] **Buyer authoring:** commodity codes, documents, addenda and Q&A answers from the workspace

<br/>

<div align="center">

**Procurement is public infrastructure. Its software should be too.**

⭐ Star the repo if your city deserves better, and open an issue to tell us what your procurement office needs.

<sub>Released under the <a href="LICENSE">MIT License</a>. All agencies, vendors and solicitations in the demo are fictional.</sub>

</div>
