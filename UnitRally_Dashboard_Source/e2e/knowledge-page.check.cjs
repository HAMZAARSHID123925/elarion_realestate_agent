/**
 * Knowledge base page check (P6-5). The API is fully mocked: nothing is read
 * from or written to the backend, Neon or Pinecone.
 *   npx vite --port 5173   (in another terminal)
 *   PLAYWRIGHT_MODULE=<path to playwright> node e2e/knowledge-page.check.cjs
 * Exit code 1 if any check fails. Screenshots go to the OS temp folder.
 */
const path = require('path'), fs = require('fs'), os = require('os');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'knowledge-page-')), BASE = `${process.env.BASE_URL || 'http://localhost:5173'}/#`;
const out = { checks: {}, calls: [], pageErrors: [] };
const ok = (k, v, extra) => { out.checks[k] = extra === undefined ? !!v : { pass: !!v, ...extra }; };
const iso = (h) => new Date(Date.now() - h * 3600000).toISOString();
const doc = (id, title, file, chunks, extra = {}) => ({ doc_id: id, company_id: 'C-DEMO-US', title, filename: file, size_bytes: 2400, version: 1,
  chunk_count: chunks, status: 'READY', error: null, uploaded_by: 'admin:phase6-samples', created_at: iso(5), updated_at: iso(5), ...extra });
const STATE = {
  canEdit: true,
  companies: [{ company_id: 'C-DEFAULT', name: 'Default company', currency: 'PKR', documents: 0, chunks: 0, namespace: 'kb-c-default-dev' },
    { company_id: 'C-DEMO-US', name: 'Demo company (US)', currency: 'USD', documents: 2, chunks: 12, namespace: 'kb-c-demo-us-dev' }],
  docs: { 'C-DEFAULT': [], 'C-DEMO-US': [doc(27, 'SAMPLE Pet Policy', 'pets.txt', 6), doc(29, 'SAMPLE Security Deposit Policy', 'security_deposit.txt', 6, { version: 2 })] },
};
(async () => {
  const b = await chromium.launch({ headless: true });
  const page = await b.newPage({ viewport: { width: 1440, height: 1100 } });
  page.on('pageerror', (e) => out.pageErrors.push(String(e)));
  await page.route('**/api/v1/**', async (r) => {
    // P10-1: the dashboard asks who is logged in first.
    if (r.request().url().includes('/api/v1/auth/me')) return r.fulfill({ json: { user_id: 'USR-E2E', email: 'admin@example.test', name: 'E2E Admin', role: 'admin', active: true, auth_enabled: true } });
    const req = r.request(), url = new URL(req.url()), p = url.pathname;
    if (req.method() !== 'GET') {
      const body = req.method() === 'POST' ? req.postDataJSON() : null;
      out.calls.push({ method: req.method(), path: p + url.search, body: body && { ...body, content_base64: body.content_base64 ? `<${body.content_base64.length} chars>` : undefined, decoded: body.content_base64 ? Buffer.from(body.content_base64, 'base64').toString() : undefined } });
      if (req.method() === 'POST') {
        const d = doc(40, 'SAMPLE Smoking Policy', body.filename, 3, { company_id: body.company_id, version: body.replace_doc_id ? 2 : 1 });
        return r.fulfill({ status: 201, json: { document: d, replaced: !!body.replace_doc_id } });
      }
      return r.fulfill({ json: { deleted: STATE.docs['C-DEMO-US'][0] } });
    }
    if (p.endsWith('/knowledge/companies')) return r.fulfill({ json: { companies: STATE.companies, can_edit: STATE.canEdit } });
    if (p.endsWith('/knowledge/documents')) {
      const c = url.searchParams.get('company_id');
      return r.fulfill({ json: { company_id: c, namespace: `kb-${c.toLowerCase()}-dev`, documents: STATE.docs[c] || [], can_edit: STATE.canEdit } });
    }
    if (/\/knowledge\/documents\/\d+$/.test(p)) return r.fulfill({ json: { ...STATE.docs['C-DEMO-US'][0], content: 'SAMPLE Pet Policy\nThis is a SAMPLE policy...\n2. Pet fees\nEach pet requires a refundable pet deposit of $400.' } });
    return r.fulfill({ json: url.pathname.includes('/approvals') ? { maintenance: [], escalations: [], renewals: [] } : [] });
  });

  await page.goto(`${BASE}/knowledge`);
  await page.getByText('Add a document').waitFor({ timeout: 30000 });
  await page.waitForTimeout(500);
  ok('no demo label', (await page.getByTestId('demo-data-label').count()) === 0);
  ok('nav has Knowledge base', (await page.getByRole('link', { name: 'Knowledge base' }).count()) >= 1);
  ok('first company has no documents, says what happens', (await page.getByTestId('no-docs').innerText()).includes('passed to your team'));
  await page.getByLabel('Company').selectOption('C-DEMO-US');
  await page.getByTestId('doc-row').first().waitFor();
  ok('US documents listed', (await page.getByTestId('doc-row').count()) === 2 && (await page.locator('main').innerText()).includes('SAMPLE Pet Policy'));
  ok('version shown', (await page.locator('main').innerText()).includes('version 2'));
  await page.getByTestId('doc-row').first().getByRole('button', { name: 'View' }).click();
  ok('view shows the text', await page.getByText('refundable pet deposit of $400').isVisible());
  await page.keyboard.press('Escape');

  // too large / wrong type is blocked before anything is sent
  const chooser = page.getByLabel('Choose a document');
  await chooser.setInputFiles({ name: 'huge.txt', mimeType: 'text/plain', buffer: Buffer.alloc(1_600_000, 'a') });
  ok('too large blocked', (await page.getByRole('button', { name: 'Upload', exact: true }).isDisabled()) && (await page.locator('main').innerText()).includes('larger than 1.5 MB'));
  await chooser.setInputFiles({ name: 'notes.docx', mimeType: 'application/octet-stream', buffer: Buffer.from('x'.repeat(100)) });
  ok('wrong type blocked', await page.getByRole('button', { name: 'Upload', exact: true }).isDisabled());
  await chooser.setInputFiles({ name: 'smoking.txt', mimeType: 'text/plain', buffer: Buffer.from('SAMPLE Smoking Policy\n\n1. Where\nNo smoking within 25 feet.') });
  await page.getByRole('button', { name: 'Upload', exact: true }).click();
  await page.waitForTimeout(500);
  const up = out.calls.find((c) => c.method === 'POST');
  ok('upload sends company, name and the file', up && up.body.company_id === 'C-DEMO-US' && up.body.filename === 'smoking.txt' && up.body.decoded.includes('No smoking within 25 feet') && up.body.replace_doc_id === null, up);
  ok('upload toast names the company', (await page.locator('body').innerText()).includes('Demo company (US) tenants'));

  await page.getByLabel('Replace pets.txt').setInputFiles({ name: 'pets-2027.txt', mimeType: 'text/plain', buffer: Buffer.from('SAMPLE Pet Policy\n\n2. Fees\nDeposit $450.') });
  await page.waitForTimeout(500);
  const rep = out.calls.filter((c) => c.method === 'POST')[1];
  ok('replace sends the document id', rep && rep.body.replace_doc_id === 27 && rep.body.filename === 'pets-2027.txt', rep);

  await page.getByRole('button', { name: 'Delete SAMPLE Pet Policy' }).click();
  ok('delete asks first', await page.getByText('will no longer be used to answer').isVisible() && !out.calls.some((c) => c.method === 'DELETE'));
  await page.getByRole('button', { name: 'Delete', exact: true }).click();
  await page.waitForTimeout(400);
  ok('delete calls the API for that company', out.calls.some((c) => c.method === 'DELETE' && c.path === '/api/v1/knowledge/documents/27?company_id=C-DEMO-US'));
  await page.screenshot({ path: path.join(DIR, 'knowledge-admin.png'), fullPage: true });

  STATE.canEdit = false;
  await page.reload(); await page.getByTestId('read-only').waitFor(); await page.waitForTimeout(300);
  ok('staff: read-only, no upload or delete', (await page.getByTestId('upload').count()) === 0 && (await page.getByRole('button', { name: /Delete|Replace/ }).count()) === 0);
  await page.setViewportSize({ width: 390, height: 900 });
  await page.reload(); await page.waitForTimeout(700);
  await page.screenshot({ path: path.join(DIR, 'knowledge-mobile.png'), fullPage: true });
  ok('no page errors', out.pageErrors.length === 0, { errors: out.pageErrors });
  fs.writeFileSync(path.join(DIR, 'knowledge-page.json'), JSON.stringify(out, null, 1));
  const failed = Object.entries(out.checks).filter(([, v]) => !(v === true || (v && v.pass)));
  console.log(`${Object.keys(out.checks).length - failed.length}/${Object.keys(out.checks).length} checks passed; output in ${DIR}`);
  if (failed.length) console.log('FAILED', JSON.stringify(failed, null, 1));
  await b.close();
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
