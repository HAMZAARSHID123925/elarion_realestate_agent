/**
 * Rent reminders page check (P5-9, P5-12, P5-13 payment methods editor). The API is fully mocked: nothing is
 * read from or written to the backend or Neon.
 *   npx vite --port 5173   (in another terminal)
 *   PLAYWRIGHT_MODULE=<path to playwright> node e2e/rent-page.check.cjs
 * Exit code 1 if any check fails. Screenshots go to the OS temp folder.
 */
const path = require('path'), fs = require('fs'), os = require('os');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'rent-page-')), BASE = `${process.env.BASE_URL || 'http://localhost:5173'}/#`;
const out = { checks: {}, posts: [], pageErrors: [] };
const ok = (k, v, extra) => { out.checks[k] = extra === undefined ? !!v : { pass: !!v, ...extra }; };
const iso = (d) => new Date(Date.now() - d * 86400000).toISOString();
const rules = { reminder_days_before: 3, remind_on_due_date: true, grace_period_days: 0, followup_every_days: 2, max_followups: 3, escalate_after_days: 5, due_day: null, ledger_start_date: null };
const owingRow = (id, name, cur, bal, days, extra = {}) => ({ charge_id: id, lease_id: `L-${id}`, tenant_id: `T-${id}`, tenant_name: name, property_address: `${id} Test Street`, unit_id: null,
  due_date: iso(days).slice(0, 10), days_overdue: days, amount: bal, amount_paid: 0, balance: bal, currency: cur, status: 'DUE', on_hold: false, hold_reason: null, tenant_hold: false,
  claim_pending: false, pre_due_reminder_at: iso(days + 3), due_reminder_at: days >= 0 ? iso(days) : null, last_followup_at: null, followup_count: 0, escalation_id: null, escalation_status: null,
  next_step: { action: 'NONE', text: 'Nothing due' }, ...extra });
const FIX = {
  owing: [owingRow(1, 'Ayesha Test', 'PKR', 55000, 9, { escalation_id: 501, escalation_status: 'OPEN', followup_count: 2 }),
          owingRow(2, 'Ben Test', 'GBP', 900, 2, { claim_pending: true }),
          owingRow(3, 'Cara Test', 'USD', 1250.5, -2, { on_hold: true, hold_reason: 'payment plan agreed', next_step: { action: 'NONE', text: 'Charge on hold' } })],
  claims: [{ payment_id: 77, charge_id: 2, lease_id: 'L-2', tenant_name: 'Ben Test', amount: 900, currency: 'GBP', method: 'bank transfer', reference: 'TX-1', paid_on: null,
             claim_text: 'I paid 900 by bank transfer ref TX-1', channel: 'whatsapp', created_at: iso(0.1), messages: 1, due_date: iso(2).slice(0, 10), charge_balance: 900, property_address: '2 Test Street' }],
  reminders: [{ reminder_id: 1, lease_id: 'L-1', tenant_name: 'Ayesha Test', kind: 'FOLLOWUP', channel: 'whatsapp', status: 'NO_TEMPLATE', mode: 'none', error_message: 'no approved template', sent_at: iso(1), due_date: iso(9).slice(0, 10), currency: 'PKR', amount: 55000 },
              { reminder_id: 2, lease_id: 'L-2', tenant_name: 'Ben Test', kind: 'DUE', channel: 'email', status: 'SENT', mode: 'email', error_message: null, sent_at: iso(2), due_date: iso(2).slice(0, 10), currency: 'GBP', amount: 900 }],
  escalations: [{ escalation_id: 501, lease_id: 'L-1', tenant_name: 'Ayesha Test', description: 'Rent of PKR 55,000 ... is 9 days overdue', status: 'OPEN', created_at: iso(4) }],
  decisions: [{ payment_id: 90, lease_id: 'L-1', tenant_name: 'Ayesha Test', amount: null, currency: 'PKR', status: 'REJECTED', source: 'tenant_claim', decided_by: 'admin:x', decided_at: iso(0.2), decision_note: 'No transfer yet.' }], companies: [{ company_id: 'C-DEFAULT', name: 'Default company', currency: 'PKR', timezone: 'Asia/Karachi', rules, payment_methods: [] },
    { company_id: 'C-DEMO-US', name: 'Demo company (US)', currency: 'USD', timezone: 'America/Chicago', rules, payment_methods: [{ method: 'Online portal (sample)', details: 'pay.example.com (sample)' }, { method: 'Bank transfer (sample)', details: null }] }],
  can_edit_settings: true,
  counts: { tenants_owing: 3, overdue: 2, outstanding_by_currency: { PKR: 55000, GBP: 900, USD: 1250.5 }, reminders_sent_30d: 1, reminders_not_sent_30d: 1, claims_pending: 1, escalations_open: 1, on_hold: 1 },
};
(async () => {
  const b = await chromium.launch({ headless: true });
  const page = await b.newPage({ viewport: { width: 1440, height: 1600 } });
  page.on('pageerror', (e) => out.pageErrors.push(String(e)));
  await page.route('**/api/v1/**', async (r) => {
    // P10-1: the dashboard asks who is logged in first.
    if (r.request().url().includes('/api/v1/auth/me')) return r.fulfill({ json: { user_id: 'USR-E2E', email: 'admin@example.test', name: 'E2E Admin', role: 'admin', active: true, auth_enabled: true } });
    const req = r.request(), url = req.url();
    if (url.includes('/api/v1/rent/overview')) return r.fulfill({ json: FIX });
    if (req.method() !== 'GET') {          // never reaches the backend
      out.posts.push({ method: req.method(), url: url.replace(/^.*\/api/, '/api'), body: req.postDataJSON() });
      return r.fulfill({ json: { tenant_notice: { status: 'SENT' } } });
    }
    return r.fulfill({ json: url.includes('/approvals') ? { maintenance: [], escalations: [], renewals: [] } : [] });
  });
  await page.goto(`${BASE}/rent`);
  await page.getByTestId('owing').waitFor({ timeout: 30000 });
  await page.waitForTimeout(700);
  const body = await page.locator('main').innerText();
  ok('3 owing rows', (await page.getByTestId('owing-row').count()) === 3);
  ok('each currency shown', ['PKR 55,000', '£900', '$1,250.50'].every((t) => body.includes(t)), { sample: body.slice(0, 0) });
  ok('no PKR on GBP/USD rows', !(await page.getByTestId('owing-row').nth(1).innerText()).includes('PKR') && !(await page.getByTestId('owing-row').nth(2).innerText()).includes('PKR'));
  ok('overdue badge', body.includes('9 days overdue') && body.includes('due in 2 days'));
  ok('escalated + hold + claim badges', body.includes('Escalated #501') && body.includes('On hold') && body.includes('Says paid'));
  ok('hold reason shown', body.includes('Hold: payment plan agreed'));
  ok('not-sent reminder explained', body.includes('Not sent (no WhatsApp template)'));
  ok('no demo label', (await page.getByTestId('demo-data-label').count()) === 0);
  ok('no payment methods note', body.includes('None yet. Tenants are told the team will share payment details.'));
  ok('rejected claim without amount reads cleanly', (await page.getByTestId('decisions').innerText()).includes('Rejected') && !(await page.getByTestId('decisions').innerText()).includes('—'));
  await page.screenshot({ path: path.join(DIR, 'rent-live.png'), fullPage: true });

  // Reject needs a reason; confirm sends the amount.
  const claim = page.getByTestId('claim').first();
  await claim.getByRole('button', { name: 'Reject' }).click();
  ok('reject without reason blocked', out.posts.length === 0);
  await claim.getByRole('button', { name: 'Confirm payment' }).click();
  await page.waitForTimeout(400);
  ok('confirm posts amount', out.posts[0] && out.posts[0].url === '/api/v1/rent/payments/77/decision' && out.posts[0].body.decision === 'confirm' && out.posts[0].body.amount === 900, out.posts[0]);
  // Mark paid (partial) and hold with reason.
  const row1 = page.getByTestId('owing-row').first();
  await row1.getByRole('button', { name: 'Mark paid' }).click();
  await page.getByLabel(/Amount received/).fill('20000');
  await page.getByRole('button', { name: 'Record payment and tell tenant' }).click();
  await page.waitForTimeout(400);
  const mp = out.posts.find((p) => p.url.endsWith('/charges/1/mark-paid'));
  ok('mark paid posts partial amount', mp && mp.body.amount === 20000, mp);
  await page.getByTestId('owing-row').nth(1).getByRole('button', { name: 'Hold' }).click();
  await page.getByRole('button', { name: 'Pause reminders' }).click();
  ok('hold without reason blocked', !out.posts.some((p) => p.url.endsWith('/charges/2/hold')));
  await page.getByLabel('Reason for the hold').fill('tenant in hospital');
  await page.getByRole('button', { name: 'Pause reminders' }).click();
  await page.waitForTimeout(400);
  const h = out.posts.find((p) => p.url.endsWith('/charges/2/hold'));
  ok('hold posts reason', h && h.body.on_hold === true && h.body.reason === 'tenant in hospital', h);
  await page.getByTestId('owing-row').nth(2).getByRole('button', { name: 'Resume' }).click();
  await page.waitForTimeout(400);
  ok('resume posts on_hold false', out.posts.some((p) => p.url.endsWith('/charges/3/hold') && p.body.on_hold === false));
  // Rules: change escalation days and save.
  const rulesBox = page.locator('[data-testid="rules"][data-company="C-DEFAULT"]');
  await rulesBox.locator('label', { hasText: 'Escalate to staff after' }).locator('input').fill('7');
  await rulesBox.getByRole('button', { name: 'Save rules' }).click();
  await page.waitForTimeout(400);
  const put = out.posts.find((p) => p.method === 'PUT');
  ok('rules PUT', put && put.url === '/api/v1/rent/settings/C-DEFAULT' && put.body.rules.escalate_after_days === 7 && !('ledger_start_date' in put.body.rules), put);

  // Payment methods: one editor per company; each saves only its own company.
  ok('one card per company', (await page.getByTestId('rules').count()) === 2);
  const us = page.locator('[data-testid="rules"][data-company="C-DEMO-US"]');
  ok('US card shows its sample methods', (await us.getByTestId('method-row').count()) === 2 && (await us.locator('input[aria-label="Method 1"]').inputValue()) === 'Online portal (sample)');
  const def = rulesBox;
  ok('default company starts empty', (await def.getByTestId('method-row').count()) === 0 && (await def.innerText()).includes('None yet'));
  const saveDef = def.getByRole('button', { name: 'Save payment methods' });
  await def.getByRole('button', { name: 'Add method' }).click();
  ok('blank method cannot be saved', await saveDef.isDisabled());
  await def.locator('input[aria-label="Method 1"]').fill('Bank transfer');
  await def.locator('input[aria-label="Details 1"]').fill(' HBL 0000-1111 ');
  await def.getByRole('button', { name: 'Add method' }).click();
  await def.locator('input[aria-label="Method 2"]').fill('bank transfer ');
  ok('duplicate method blocked', (await saveDef.isDisabled()) && (await def.innerText()).includes('only once'));
  await def.getByRole('button', { name: 'Remove method 2' }).click();
  const before = out.posts.length;
  await saveDef.click(); await page.waitForTimeout(400);
  const mput = out.posts.slice(before).find((p) => p.method === 'PUT');
  ok('methods PUT for that company only', mput && mput.url === '/api/v1/rent/settings/C-DEFAULT' && JSON.stringify(mput.body) === JSON.stringify({ payment_methods: [{ method: 'Bank transfer', details: 'HBL 0000-1111' }] }), mput);
  const before2 = out.posts.length;
  await us.getByRole('button', { name: 'Remove method 2' }).click();
  await us.getByRole('button', { name: 'Save payment methods' }).click(); await page.waitForTimeout(400);
  const uput = out.posts.slice(before2).find((p) => p.method === 'PUT');
  ok('US methods PUT', uput && uput.url === '/api/v1/rent/settings/C-DEMO-US' && uput.body.payment_methods.length === 1, uput);

  // Non-admin: no editors, rules and methods read-only.
  FIX.can_edit_settings = false;
  await page.reload(); await page.getByTestId('owing').waitFor(); await page.waitForTimeout(500);
  ok('non-admin sees no editors', (await page.getByTestId('methods').count()) === 0 && (await page.getByRole('button', { name: /Save (rules|payment methods)/ }).count()) === 0);
  ok('non-admin sees methods read-only', (await page.getByTestId('methods-readonly').count()) === 2 && (await page.locator('main').innerText()).includes('Online portal (sample) (pay.example.com (sample))'));
  ok('non-admin rule inputs disabled', await page.locator('[data-testid="rules"] input[type="number"]').first().isDisabled());
  await page.screenshot({ path: path.join(DIR, 'rent-readonly.png'), fullPage: true });
  FIX.can_edit_settings = true;
  await page.setViewportSize({ width: 390, height: 900 });
  await page.goto(`${BASE}/rent`); await page.getByTestId('owing').waitFor(); await page.waitForTimeout(500);
  await page.screenshot({ path: path.join(DIR, 'rent-mobile.png'), fullPage: true });
  ok('no page errors', out.pageErrors.length === 0);
  fs.writeFileSync(path.join(DIR, 'rent-page.json'), JSON.stringify(out, null, 1));
  const failed = Object.entries(out.checks).filter(([, v]) => !(v === true || (v && v.pass)));
  console.log(`${Object.keys(out.checks).length - failed.length}/${Object.keys(out.checks).length} checks passed; output in ${DIR}`);
  if (failed.length) console.log('FAILED', JSON.stringify(failed, null, 1));
  await b.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
