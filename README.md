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
      <p><b>🔏 Seal it and get proof.</b> Drop a proposal and your browser fingerprints it with SHA-256 before anything leaves your machine. That hash is your receipt that the file you sealed is the file they open.</p>
    </td>
  </tr>
</table>

### The details that make it feel finished

- 🌗 **Light and dark themes** that follow your OS, remembered per device, with no flash on load
- 🎞️ **View Transitions** so pages morph instead of blink, and everything calms down under `prefers-reduced-motion`
- ♿ **Built toward WCAG 2.1 AA:** skip link, visible focus rings, real buttons and landmarks, `aria-live` results, and status always shown with an icon and words
- 🔔 **Follow any bid** in one click and get every addendum and Q&A answer (stored locally in demo mode)
- 🧭 **Shareable URLs** for every filter, sort and solicitation
- 💀 **Skeletons, not spinners.** Filters keep the previous results on screen while new ones load
- 📈 **Charts held to a validated dataviz palette:** single-hue bars, reserved status colors, and the table doubles as the chart's accessible view

<br/>

## Quick start

**Demo mode (no database needed): about 30 seconds**

```bash
git clone https://github.com/jraines442/cc3-bboard.git && cd cc3-bboard
npm install
npm run dev
```

Open **<http://localhost:5173>**. The API serves a realistic, fictional dataset of four agencies and thirteen solicitations from memory, with every date relative to server start, so countdowns are always live.

**Full stack (Postgres, Redis, MinIO) with Docker**

```bash
cp .env.example .env
docker compose up --build
```

| Service       | URL                            |
| :------------ | :----------------------------- |
| Web app       | <http://localhost:5173>        |
| API health    | <http://localhost:3000/health> |
| MinIO console | <http://localhost:9001>        |

Ports come from `.env` (`API_PORT`, `WEB_PORT`). Nothing is hardcoded across files.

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
    M[(MinIO / S3<br/>bid documents)]
  end
  W -- /api via Vite proxy --> A
  W -. import type .-> C
  A -. import type .-> C
  A --> P
  A --> R
  A --> M
```

| Path                      | What lives there                                                                                            |
| :------------------------ | :---------------------------------------------------------------------------------------------------------- |
| `apps/web`                | React UI: bid board, solicitation detail, buyer dashboard, vendor portal, command palette                   |
| `apps/api`                | Express API with Zod-validated queries; demo dataset in `src/demo/seed.ts`                                  |
| `packages/contracts`      | Type-only API contracts shared by web and API, one source of truth for the wire format                      |
| `packages/database`       | Prisma schema: users, orgs, solicitations, commodity codes, documents, addenda, Q&A, submissions, audit log |
| `scripts/record-demo.mjs` | Drives a real browser through the app and encodes the README GIF                                            |

**API (demo mode)**

| Endpoint                                                          | Returns                                                           |
| :---------------------------------------------------------------- | :---------------------------------------------------------------- |
| `GET /api/solicitations?q=&status=&type=&department=&code=&sort=` | Filtered list plus facet counts                                   |
| `GET /api/solicitations/:id`                                      | Full detail: scope, timeline, documents, addenda, Q&A, tabulation |
| `GET /api/stats`                                                  | Open count, open value, awarded value, vendors                    |
| `GET /api/activity`                                               | Recent public activity feed                                       |
| `GET /api/vendor/portal`                                          | Demo vendor profile, commodity-code matches and sealed bids       |

<br/>

## Scripts

| Command                               | Does                                                                                                                   |
| :------------------------------------ | :--------------------------------------------------------------------------------------------------------------------- |
| `npm run dev`                         | API and web app together, with hot reload                                                                              |
| `npm run build`                       | Production build of both apps                                                                                          |
| `npm run lint` / `lint:fix`           | ESLint: strict typescript-eslint, React hooks, fast-refresh rules                                                      |
| `npm run format` / `format:check`     | Prettier                                                                                                               |
| `npm run typecheck`                   | `tsc` across both apps from a shared strict base config                                                                |
| `npm run demo:gif`                    | Re-records `docs/demo.gif` (add `-- --shots` for PNG stills). Needs `npm run dev` running and Edge or Chrome installed |
| `npm run db:validate` / `db:generate` | Prisma schema check and client generation                                                                              |

<br/>

## Roadmap

Honest status: **the experience is real; the persistence and security layer is next.** Demo mode serves fictional data from memory, and following a bid and sealing a bid are browser-only until Phase 2.

- [x] **Phase 1:** workspaces, Docker stack, normalized Prisma schema
- [x] **Phase 3 preview:** public bid board, solicitation detail, buyer dashboard, vendor portal, command palette, theming
- [ ] **Phase 2:** Prisma-backed REST API, auth and RBAC, rate limiting, MinIO signed URLs
- [ ] **Sealed-bid engine:** server-enforced cutoffs, locked downloads until an audited official opening
- [ ] **Alerts:** BullMQ commodity-code matching, with instant and daily-digest email
- [ ] **Immutable audit log:** user, IP and UTC timestamp on every critical state change
- [ ] **Seed script** for Postgres with the same municipal dataset

<br/>

<div align="center">

**Procurement is public infrastructure. Its software should be too.**

⭐ Star the repo if your city deserves better, and open an issue to tell us what your procurement office needs.

<sub>Released under the <a href="LICENSE">MIT License</a>. All agencies, vendors and solicitations in the demo are fictional.</sub>

</div>
