/**
 * What is backed by real FastAPI data, and what is still demo-only.
 *
 * Demo-only UI is hidden (not deleted) while its flag is false. When a step connects the
 * real data, wire the component to the API and flip its flag to true.
 */
export const liveFeatures = {
  /** Red emergency banner on every page. Real source: paused approvals + escalations (step 6). */
  emergencyBanner: false,
  /** Bell dropdown items and its red dot (step 6). */
  notifications: false,
  /** Approvals count badge in the sidebar and mobile bar. Live: GET /api/v1/approvals (step 6). */
  approvalsBadge: true,
  /** "N live" badge on Live calls (step 13). */
  liveCallsBadge: false,
  /** "N AI agents online" card at the bottom of the sidebar (needs an agent-status endpoint). */
  agentsOnline: false,
  /** Ask UnitRally answers and suggestions. Live: POST /api/v1/faq/query (P6-8). */
  ask: true,
  /** Signed-in user's name/initials in the top bar (JWT login, after step 3). */
  profile: false,
} as const;

/**
 * Routes whose page reads real data. Every other route shows a "Demo data" label.
 * Add a route here when its page is connected (that also removes its label).
 */
export const connectedRoutes: ReadonlySet<string> = new Set(['/', '/maintenance', '/conversations', '/approvals', '/properties', '/leasing', '/rent', '/knowledge']);

/** Neutral stand-in for the top-bar profile until JWT login exists. */
export const placeholderUser = { initials: 'A', short: 'Admin' };
