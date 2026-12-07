# Verification boundaries

P1-T01 browser smoke tests cover the real rendered preview: root routing, truthful disconnected state, working navigation, no page overflow/client errors, keyboard skip navigation and 404 recovery.

Run `npx playwright install chromium` once, then `npm test`. Local tests start a dedicated loopback dev server at port 3100; CI tests the production build. Browser traces/failures are ignored by Git.

Add calculation/guard unit tests and database/RLS integration tests with their actual features. This suite makes no authentication, permission or tenant-isolation claims; those features are not implemented yet.
