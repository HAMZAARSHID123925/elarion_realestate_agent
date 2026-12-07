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
  data/api.ts         Where to connect the FastAPI backend
  state/store.tsx     App state: theme, approvals, audit log, tickets, leads
```

## Connecting the backend

All numbers come from `src/data/mock.ts`. Implement the endpoints listed in `src/data/api.ts`,
then replace the mock imports page by page. Live calls and transcripts work best over a WebSocket.
Set `VITE_API_URL` in a `.env` file.
