let pw; try { pw = require('playwright'); } catch (_) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const { chromium } = pw;
const http = require('http'), fs = require('fs'), path = require('path');
const { makeEnv } = require('./mock');
const T = makeEnv(); const { post, mails, env } = T;
const SITE = path.join(__dirname, '..', 'site');
const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png' };
const srv = http.createServer((q, s) => { let p = decodeURIComponent(q.url.split('?')[0]); if (p === '/') p = '/index.html'; const f = path.join(SITE, p); if (!f.startsWith(SITE) || !fs.existsSync(f)) { s.writeHead(404); return s.end('nf'); } s.writeHead(200, { 'content-type': mime[path.extname(f)] || 'application/octet-stream' }); s.end(fs.readFileSync(f)); });
let fails = 0; const ok = (c, m) => { if (!c) { fails++; console.log('FAIL:', m); } else console.log('ok  :', m); };
(async () => {
  await new Promise(r => srv.listen(8765, r));
  env.__api.initializeJoinKit();
  const sa = post({ action: 'super_login', secret: T.props.SUPER_ADMIN_SECRET }).auth_token;
  T.props.APP_BASE_URL = 'http://localhost:8765';
  const r0 = post({ action: 'super_upsert_tenant', auth_token: sa, company_id: 'ACME', company_name: 'Acme Corp', admin_name: 'Anita', admin_email: 'hr@acme.test', admin_pin: 'AdminPass123' });
  // seed data through API so UI has something to show
  const ad = post({ action: 'admin_login', company_id: 'ACME', pin: 'AdminPass123' }).auth_token;
  post({ action: 'asset_upsert', auth_token: ad, name: 'ThinkPad T14', category: 'Laptop', brand: 'Lenovo', model: 'T14', serial_no: 'SN1', purchase_cost: 80000, purchase_date: '2025-01-01', warranty_end: '2026-12-20' });
  post({ action: 'asset_upsert', auth_token: ad, name: 'Dell Monitor', category: 'Monitor', serial_no: 'SN2' });
  const e1 = post({ action: 'emp_upsert', auth_token: ad, full_name: 'Ravi Kumar', email: 'ravi@acme.test', department: 'Sales', send_invite: false });
  post({ action: 'emp_set_pin', auth_token: ad, emp_id: e1.emp_id, pin: 'Ravi@12345' });
  const exe = process.env.PW_CHROMIUM || undefined;
  const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox'] });
  const ctx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', e => errors.push('pageerror: ' + e.message)); page.on('console', m => { if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push('console: ' + m.text()); });
  await ctx.route('https://script.google.com/macros/s/TEST/exec', async (route) => {
    const body = route.request().postData(); const out = env.__api.doPost({ postData: { contents: body } }).t;
    await route.fulfill({ status: 200, contentType: 'application/json', body: out });
  });
  await page.addInitScript(() => { localStorage.setItem('cd_api_url', 'https://script.google.com/macros/s/TEST/exec'); });
  // ---- admin
  await page.goto('http://localhost:8765/admin.html');
  await page.fill('input[placeholder="Company ID"]', 'ACME'); await page.fill('input[placeholder="Admin password"]', 'AdminPass123'); await page.click('text=Sign in');
  await page.waitForSelector('text=Dashboard', { timeout: 8000 });
  ok(await page.locator('.kpi, .card.kpi').count() >= 8, 'admin dashboard KPIs render');
  for (const v of ['assets', 'people', 'onboarding', 'offboarding', 'requests', 'audit', 'labels', 'templates', 'reports', 'settings', 'activity']) {
    await page.evaluate((v) => { location.hash = '#' + v; }, v); await page.waitForTimeout(500);
    const empty = await page.locator('#main .empty').count(); const txt = (await page.locator('#main').innerText()).slice(0, 80).replace(/\n/g, ' ');
    ok(txt.length > 3 && !/is not a function|undefined/.test(txt), 'view ' + v + ' renders: "' + txt + '"');
  }
  await page.evaluate(() => { location.hash = '#assets'; }); await page.waitForTimeout(600);
  ok(await page.locator('text=LAP-00001').count() > 0, 'asset list shows LAP-00001');
  await page.click('text=LAP-00001'); await page.waitForSelector('canvas.qr', { timeout: 5000 }); ok(true, 'asset drawer shows QR canvas');
  await page.click('.modal-body button.btn.sm.primary:text-is("Assign")'); await page.waitForSelector('select[name=emp_id]');
  await page.selectOption('select[name=emp_id]', { index: 0 }); await page.click('.modal-foot button:has-text("Assign")'); await page.waitForTimeout(800);
  ok(mails.some(m => /Asset assigned/.test(m.subject)), 'assign from UI sent e-mail');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await page.evaluate(() => { location.hash = '#onboarding'; }); await page.waitForTimeout(400);
  await page.click('text=+ Start onboarding'); await page.waitForSelector('select[name=emp_id]'); await page.selectOption('select[name=emp_id]', { index: 0 }); await page.click('.modal-foot button:has-text("Start")');
  await page.waitForSelector('.task', { timeout: 6000 }).catch(async () => { console.log('ERRS:', JSON.stringify(errors), 'HTML:', (await page.locator('.modal-body').last().innerHTML().catch(()=>'')).slice(0,400)); console.log('TOASTS:', await page.locator('#toasts').innerText().catch(()=>'none'), '| MODAL:', (await page.locator('.modal').last().innerText().catch(()=>'none')).slice(0,300), '| BODY:', (await page.locator('.modal-body').last().innerText().catch(()=>'')).slice(0,300)); throw new Error('no tasks'); }); ok(await page.locator('.task').count() >= 8, 'workflow modal shows checklist');
  await page.screenshot({ path: '/tmp/admin_workflow.png' });
  // ---- staff
  const sp = await ctx.newPage(); sp.on('response', async (r) => { if (r.url().includes('/exec')) { try { const t = await r.text(); if (/staff_login|"status":"error"/.test(t) || true) console.log('API<-', t.slice(0, 160)); } catch (_) {} } }); sp.on('pageerror', e => errors.push('staff pageerror: ' + e.message));
  await sp.goto('http://localhost:8765/staff.html');
  await sp.fill('input[placeholder="Company ID"]', 'ACME'); await sp.fill('input[placeholder="Employee ID or e-mail"]', e1.emp_id); await sp.fill('input[placeholder="Password"]', 'Ravi@12345'); await sp.click('button:has-text("Sign in")');
  await sp.waitForSelector('text=Assets with me', { timeout: 6000 }).catch(async () => { console.log('STAFF PAGE TEXT:', (await sp.locator('body').innerText()).slice(0, 400)); throw new Error('staff login failed'); }); ok(true, 'staff home renders');
  for (const t of ['My assets', 'Tasks', 'Requests', 'Profile']) { await sp.click('.tabs >> text=' + t); await sp.waitForTimeout(250); const txt = await sp.locator('.main').innerText(); ok(!/is not a function|undefined/.test(txt), 'staff tab ' + t + ' renders'); }
  await sp.screenshot({ path: '/tmp/staff.png' });
  // ---- scan page (public) + superadmin
  const detail = post({ action: 'asset_get', auth_token: ad, asset_id: 'LAP-00001' });
  const pp = await ctx.newPage(); await pp.goto('http://localhost:8765/scan.html?c=ACME&a=LAP-00001&k=' + detail.asset.qr_token); await pp.waitForSelector('text=Property of', { timeout: 6000 });
  ok(await pp.locator('text=Acme Corp').count() > 0 && !(await pp.content()).includes('Ravi'), 'public scan page shows company, hides holder');
  const su = await ctx.newPage(); await su.goto('http://localhost:8765/superadmin.html'); await su.fill('input[type=password]', T.props.SUPER_ADMIN_SECRET); await su.click('button:has-text("Sign in")');
  await su.waitForSelector('text=Acme Corp', { timeout: 6000 }); ok(true, 'superadmin lists tenants');
  // ---- mobile layout sanity
  const mob = await browser.newContext({ viewport: { width: 390, height: 800 } }); const mp = await mob.newPage();
  await mp.addInitScript(() => { localStorage.setItem('cd_api_url', 'https://script.google.com/macros/s/TEST/exec'); });
  await mp.route('https://script.google.com/macros/s/TEST/exec', async (route) => { const out = env.__api.doPost({ postData: { contents: route.request().postData() } }).t; await route.fulfill({ status: 200, contentType: 'application/json', body: out }); });
  await mp.goto('http://localhost:8765/staff.html'); await mp.fill('input[placeholder="Company ID"]', 'ACME'); await mp.fill('input[placeholder="Employee ID or e-mail"]', e1.emp_id); await mp.fill('input[placeholder="Password"]', 'Ravi@12345'); await mp.click('button:has-text("Sign in")');
  await mp.waitForSelector('text=Assets with me'); const overflow = await mp.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 2); ok(!overflow, 'no horizontal overflow on 390px phone');
  await mp.screenshot({ path: '/tmp/staff_mobile.png' });
  ok(errors.length === 0, 'no JS errors: ' + errors.join(' | '));
  await browser.close(); srv.close(); console.log(fails ? fails + ' UI FAILURES' : 'ALL UI CHECKS PASSED');
})().catch(e => { console.log('CRASH', e); process.exit(1); });
