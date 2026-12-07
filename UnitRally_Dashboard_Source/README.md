# UnitRally AI — Operations Dashboard (frontend)

React 18 + TypeScript + Vite + Tailwind CSS + Framer Motion. Brand tokens come from the Stitch design system
(Forest Dark `#212B20`, Volt Lime `#D2FB3B`, Cream White `#FDFEF9`, Outfit + Inter).

## Run it

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # type-checks, then builds to dist/
```

## Pages (src/pages)

| Page | Highlights |
|---|---|
| Overview | Ask UnitRally, count-up KPIs with 3D tilt, live AI command center, flip-card approvals, 3D building |
| Live calls | Big live panel (waveform, streaming transcript, take over) + finished calls |
| Approvals | Pending queue with notes, 3D flip on decide, undo, live audit log |
| Conversations | Filters (channel, department, urgency, status, search), recording player, per-department workflow tracker, reply |
| Maintenance | Drag-and-drop ticket board, emergencies pinned, detail drawer |
| Rent reminders | Reply-status filters, nudge, batch follow-up with progress, live WhatsApp preview, timing |
| Leasing | Drag-and-drop pipeline, viewings, units the AI offers (links to 3D view) |
| Properties | Rotating 3D buildings, explode floors, clickable unit windows, unit history, directory |
| Vendors | Cards, preferred star, search, add-vendor modal |
| Reports | ROI hero, area/bar/donut charts with hover, CSV + PDF export |
| Automations | Workflow toggles, cost + confidence sliders with live impact, emergency words, voice preview, knowledge base upload, save bar |
| Settings | Emergency contacts, alert channels, test alert, team roles, integrations, profile, dark mode |

Global: one grouped sidebar, mobile bottom bar + "More" sheet, emergency banner on every page (with sound),
Ctrl/Cmd + K command palette, dark mode, reduced-motion support.

## Structure

```
src/
  components/layout   AppShell (sidebar, top bar, emergency banner, mobile nav), Ask (panel + Ctrl K palette), nav config
  components/ui       Badges, toggles, segmented control, count-up, tilt card, sparkline, modal, drawer
  components/charts   Dependency-free SVG area, bar and donut charts
  components/building 3D building, building picker, unit detail
  components/overview KPI row, live command center, approval flip cards
  data/mock.ts        ALL sample data (one source of truth)
  lib/api             FastAPI client, response types, useApi hook
  state/store.tsx     App state: theme, approvals, audit log, tickets, leads
```

## Connecting the backend

FastAPI (`langgraph_agent/`) is the only backend. The browser calls same-origin `/api/v1/...`
paths through `src/lib/api/client.ts`; in development the Vite dev server proxies `/api` and
`/health` to `FASTAPI_URL` (default `http://127.0.0.1:8080`).

```bash
cp .env.example .env.local   # optional: set FASTAPI_URL / FASTAPI_API_KEY
npm run dev                  # FastAPI must be running on FASTAPI_URL
```

- `src/lib/api/client.ts`  fetch wrapper (timeouts, readable errors, Bearer token slot for JWT login)
- `src/lib/api/types.ts`   response shapes mirrored from `langgraph_agent/app/api/schemas.py`
- `src/lib/api/useApi.ts`  per-section loading / error / data hook

**Never put an API key or secret in a `VITE_` variable**: those ship to the browser, and
`vite.config.ts` refuses to start if one looks like a secret. `FASTAPI_API_KEY` is used only by
the local dev proxy. A JWT login page (`POST /api/v1/auth/login`) comes before any deployment.

Live pages: Overview. All other pages still read `src/data/mock.ts` until they are connected.
