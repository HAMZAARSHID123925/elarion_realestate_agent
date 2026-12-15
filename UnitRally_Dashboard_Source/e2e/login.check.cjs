/**
 * Login check (P10-1) against the REAL backend: the core API (ENABLE_API_AUTH=true) on the dev branch.
 *   core API on 8080 and `npx vite --port 5173` running
 *   LOGIN_FILE=<file written by scripts/create_dashboard_user.py> PLAYWRIGHT_MODULE=<playwright> node e2e/login.check.cjs
 * The password is read from LOGIN_FILE and never printed. Exit code 1 if any check fails.
 */
const fs = require('fs'), path = require('path'), os = require('os');
const { chromium } = require(process.env.PLAYWRIGHT_MODULE || 'playwright');
const BASE = `${process.env.BASE_URL || 'http://localhost:5173'}/#`;
const login = fs.readFileSync(process.env.LOGIN_FILE, 'utf8');
const EMAIL = /Email:\s*(\S+)/.exec(login)[1], PASSWORD = /Password:\s*(\S+)/.exec(login)[1];
const DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'login-check-'));
const out = { checks: {}, pageErrors: [], apiStatus: {} };
const ok = (k, v) => { out.checks[k] = !!v; };

(async () => {
  const b = await chromium.launch({ headless: true });
  const page = await b.newPage({ viewport: { width: 1440, height: 1000 } });
  page.on('pageerror', (e) => out.pageErrors.push(String(e)));
  page.on('response', (r) => {
    const u = r.url();
    if (u.includes('/api/v1/')) out.apiStatus[u.replace(/^.*\/api/, '/api').split('?')[0]] = r.status();
  });

  await page.goto(`${BASE}/`);
  await page.getByTestId('login-form').waitFor({ timeout: 60000 });
  ok('login page shown first, no dashboard', (await page.getByTestId('profile-button').count()) === 0);

  await page.fill('input[name=email]', EMAIL);
  await page.fill('input[name=password]', 'definitely-wrong-password');
  await page.click('button[type=submit]');
  await page.getByTestId('login-error').waitFor({ timeout: 60000 });
  ok('wrong password refused', (await page.getByTestId('login-error').innerText()).includes('Incorrect email or password'));

  await page.fill('input[name=password]', PASSWORD);
  await page.click('button[type=submit]');
  await page.getByTestId('profile-name').waitFor({ timeout: 60000 });
  ok('avatar shows the logged-in user', (await page.getByTestId('profile-name').innerText()) === 'Dev Admin');
  await page.getByTestId('profile-button').click();
  ok('menu shows the role', (await page.getByTestId('profile-role').innerText()).startsWith('Role: Admin'));
  await page.keyboard.press('Escape');
  await page.mouse.click(700, 600);
  await page.waitForTimeout(8000);   // let the Overview load its data (Neon is far away)
  const token = await page.evaluate(() => sessionStorage.getItem('elarion.token'));
  ok('token kept for this tab', !!token);
  ok('overview data calls succeed with the token', Object.entries(out.apiStatus)
    .filter(([u]) => !u.startsWith('/api/v1/auth')).some(([, s]) => s === 200));
  await page.screenshot({ path: path.join(DIR, 'logged-in.png') });

  await page.reload();
  await page.getByTestId('profile-name').waitFor({ timeout: 60000 });
  ok('still logged in after reload', true);

  const noToken = await page.evaluate(async () => (await fetch('/api/v1/rent/settings')).status);
  ok('API refuses a call without a token (401)', noToken === 401);
  const withToken = await page.evaluate(async (t) => (await fetch('/api/v1/rent/settings', { headers: { Authorization: `Bearer ${t}` } })).status, token);
  ok('API accepts the admin token', withToken === 200);

  await page.getByTestId('profile-button').click();
  await page.getByTestId('logout').click();
  await page.getByTestId('login-form').waitFor({ timeout: 30000 });
  ok('logout returns to the login page', true);
  ok('logout dropped the token', (await page.evaluate(() => sessionStorage.getItem('elarion.token'))) === null);
  await page.screenshot({ path: path.join(DIR, 'logged-out.png') });
  ok('no page errors', out.pageErrors.length === 0);

  await b.close();
  const failed = Object.entries(out.checks).filter(([, v]) => !v).map(([k]) => k);
  console.log(JSON.stringify({ ...out, apiStatus: undefined, failed, screenshots: DIR }, null, 1));
  process.exit(failed.length ? 1 : 0);
})().catch((e) => { console.error(String(e).replace(PASSWORD, '***')); process.exit(1); });
