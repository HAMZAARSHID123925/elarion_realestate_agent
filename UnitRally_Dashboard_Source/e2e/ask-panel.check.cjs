/**
 * Ask UnitRally check (P6-8). The API is fully mocked: nothing reaches the backend.
 *   npx vite --port 5173   (in another terminal)
 *   PLAYWRIGHT_MODULE=<path to playwright> node e2e/ask-panel.check.cjs
 * Exit code 1 if any check fails. Screenshots go to the OS temp folder.
 */
const path = require('path'), fs = require('fs'), os = require('os');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'ask-panel-')), BASE = `${process.env.BASE_URL || 'http://localhost:5173'}/#`;
const out = { checks: {}, asks: [], pageErrors: [] };
const ok = (k, v, extra) => { out.checks[k] = extra === undefined ? !!v : { pass: !!v, ...extra }; };
const companies = [{ company_id: 'C-DEFAULT', name: 'Default company', currency: 'PKR', documents: 0, chunks: 0, namespace: 'kb-c-default-dev' },
  { company_id: 'C-DEMO-US', name: 'Demo company (US)', currency: 'USD', documents: 8, chunks: 55, namespace: 'kb-c-demo-us-dev' }];
const ANSWERS = [
  { status: 200, json: { query: 'How much is the pet deposit?', answer: 'Each pet requires a refundable pet deposit of $400. (Source: SAMPLE Pet Policy, 2. Pet fees)',
    company_id: 'C-DEMO-US', intent: 'KNOWLEDGE', coverage: 'full', sources: [{ title: 'SAMPLE Pet Policy', section: '2. Pet fees', doc_id: 27 }],
    would_hand_off: false, context: { faq_turn: true, user_query: 'How much is the pet deposit?', property_search: null } } },
  { status: 200, json: { query: 'Is there a bike room?', answer: "This isn't covered by Demo company (US)'s policy documents, so a tenant asking it would be handed to your team (FAQ hand-off).",
    company_id: 'C-DEMO-US', intent: 'KNOWLEDGE', coverage: 'not_found', sources: [], would_hand_off: true,
    context: { faq_turn: true, user_query: 'Is there a bike room?', property_search: { filters: { location: 'Austin' }, open: true, pending: 'budget' } } } },
  { status: 200, json: { query: '3k', answer: 'I found 1 house in Austin within $3,000:\n- SAMPLE 3-Bed House, Crestview (Crestview, Austin): $2,895/month',
    company_id: 'C-DEMO-US', intent: 'PROPERTY', coverage: null, sources: [], would_hand_off: false, context: { faq_turn: true } } },
  { status: 502, json: { detail: "The assistant couldn't answer right now (TimeoutError). A tenant would get a hand-off to your team." } },
];
(async () => {
  const b = await chromium.launch({ headless: true });
  const page = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', (e) => out.pageErrors.push(String(e)));
  await page.addInitScript(() => localStorage.removeItem('ask-company'));
  await page.route('**/api/v1/**', async (r) => {
    // P10-1: the dashboard asks who is logged in first.
    if (r.request().url().includes('/api/v1/auth/me')) return r.fulfill({ json: { user_id: 'USR-E2E', email: 'admin@example.test', name: 'E2E Admin', role: 'admin', active: true, auth_enabled: true } });
    const req = r.request(), p = new URL(req.url()).pathname;
    if (p.endsWith('/faq/query')) { out.asks.push(req.postDataJSON()); const a = ANSWERS[out.asks.length - 1]; return r.fulfill({ status: a.status, json: a.json }); }
    if (p.endsWith('/knowledge/companies')) return r.fulfill({ json: { companies, can_edit: true } });
    if (p.endsWith('/knowledge/documents')) return r.fulfill({ json: { company_id: 'C-DEMO-US', namespace: 'kb', documents: [], can_edit: true } });
    return r.fulfill({ json: p.includes('/approvals') ? { maintenance: [], escalations: [], renewals: [] } : [] });
  });
  // the Ctrl+K palette (same AskPanel as the Overview), opened on a page with simple mocks
  await page.goto(`${BASE}/knowledge`);
  await page.getByText('Add a document').waitFor({ timeout: 30000 });
  await page.keyboard.press('Control+k');
  const dlg = page.getByRole('dialog', { name: 'Ask UnitRally' });
  const input = dlg.locator('#ask-palette');
  await input.waitFor({ timeout: 10000 });
  await page.waitForTimeout(600);
  ok('not "coming soon"', (await dlg.getByTestId('ask-coming-soon').count()) === 0 && await input.isEnabled());
  ok('defaults to the company with documents', (await dlg.getByLabel('Company').inputValue()) === 'C-DEMO-US');
  ok('real suggestions, no demo ones', await dlg.getByRole('button', { name: 'How much is the pet deposit?' }).isVisible()
    && (await dlg.getByText('Send a rent reminder to Maple 2B').count()) === 0);

  await dlg.getByRole('button', { name: 'How much is the pet deposit?' }).click();
  await dlg.getByTestId('ask-sources').waitFor({ timeout: 10000 });
  ok('asks the API for that company, no context first', out.asks[0].company_id === 'C-DEMO-US' && out.asks[0].query === 'How much is the pet deposit?' && out.asks[0].context === null, out.asks[0]);
  ok('shows the answer and its source', (await dlg.getByTestId('ask-answer').innerText()).includes('$400')
    && (await dlg.getByTestId('ask-sources').innerText()) === 'Based on: SAMPLE Pet Policy, 2. Pet fees');
  ok('no hand-off note on an answered question', (await dlg.getByTestId('ask-handoff').count()) === 0);
  await page.screenshot({ path: path.join(DIR, 'ask-answer.png') });

  await input.fill('Is there a bike room?'); await input.press('Enter');
  await dlg.getByTestId('ask-handoff').waitFor({ timeout: 10000 });
  ok('second question sends the previous context', out.asks[1].context && out.asks[1].context.user_query === 'How much is the pet deposit?', out.asks[1]);
  ok('not covered: says a tenant would be handed off', (await dlg.getByTestId('ask-sources').innerText()).includes('Not in the policy documents'));

  await input.fill('3k'); await input.press('Enter');
  await dlg.getByText('$2,895/month').waitFor({ timeout: 10000 });
  ok('property search context goes back', out.asks[2].context.property_search.open === true, out.asks[2]);
  ok('listing reply keeps its line breaks', (await dlg.getByTestId('ask-answer').innerText()).includes('\n- SAMPLE 3-Bed House'));
  ok('listings named as the source', (await dlg.getByTestId('ask-sources').innerText()) === 'Based on: Company listings');
  await page.screenshot({ path: path.join(DIR, 'ask-listings.png') });

  await input.fill('Where do I park?'); await input.press('Enter');
  await dlg.getByTestId('ask-error').waitFor({ timeout: 10000 });
  ok('backend failure shown, nothing invented', (await dlg.getByTestId('ask-error').innerText()).includes("couldn't answer right now"));

  await dlg.getByLabel('Company').selectOption('C-DEFAULT'); await page.waitForTimeout(800);
  ok('switching company clears the answer and error', (await dlg.getByTestId('ask-answer').count()) === 0 && (await dlg.getByTestId('ask-error').count()) === 0);
  ok('no page errors', out.pageErrors.length === 0, { errors: out.pageErrors });
  fs.writeFileSync(path.join(DIR, 'ask-panel.json'), JSON.stringify(out, null, 1));
  const failed = Object.entries(out.checks).filter(([, v]) => !(v === true || (v && v.pass)));
  console.log(`${Object.keys(out.checks).length - failed.length}/${Object.keys(out.checks).length} checks passed; output in ${DIR}`);
  if (failed.length) console.log('FAILED', JSON.stringify(failed, null, 1));
  await b.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
