let pw; try { pw = require('playwright'); } catch (_) { pw = require('/opt/npm-tools/node_modules/playwright'); }
const { chromium } = pw;
const http = require('http'), fs = require('fs'), path = require('path');
const SITE = path.join(__dirname, '..', 'site');
const srv = http.createServer((q, s) => { let u0 = decodeURIComponent(q.url.split('?')[0]); if (u0 === '/') u0 = '/index.html'; const f = path.join(SITE, u0); if (!fs.existsSync(f)) { s.writeHead(404); return s.end(); } s.writeHead(200, { 'content-type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); s.end(fs.readFileSync(f)); });
const urls = [
  'https://yourname.github.io/joinkit/scan.html?c=ACME&a=LAP-00001&k=7QX2M9ABCD',
  'http://localhost:8765/scan.html?c=SHIVTRIX-ENT&e=EMP-0042&k=ZK81PLMN0Q',
  'https://some-long-host-name.example.org/apps/joinkit-asset-hr/scan.html?c=VERYLONGCOMPANY_ID_123&a=NET-0000123&k=ABCDEFGHJK'
];
(async () => {
  await new Promise(r => srv.listen(8766, r));
  const b = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || undefined, args: ['--no-sandbox'] });
  const p = await b.newPage(); await p.goto('http://localhost:8766/index.html'); 
  for (let i = 0; i < urls.length; i++) {
    const data = await p.evaluate(async (u) => { const m = await import('/qr-engine.js'); const c = document.createElement('canvas'); m.renderQrToCanvas(c, u, 300); return c.toDataURL('image/png'); }, urls[i]);
    fs.writeFileSync('/tmp/qr' + i + '.png', Buffer.from(data.split(',')[1], 'base64'));
  }
  await b.close(); srv.close();
})();
