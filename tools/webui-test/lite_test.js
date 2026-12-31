// Weboberfläche der Lite-Variante (Heltec V3, E52) gegen den Mock:
//   GW_LITE=1 python -I mock_server.py 8767   (eigenes Fenster)
//   node lite_test.js
const puppeteer = require('puppeteer-core');
let fails = 0;
const check = (n, ok, i = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (i !== '' ? ' -> ' + i : '')); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage();
  const errors = [], urls = [];
  p.on('pageerror', e => errors.push(e.message));
  p.on('request', r => urls.push(r.url()));
  await p.goto('http://127.0.0.1:' + (process.env.MOCK_PORT || 8767) + '/', { waitUntil: 'networkidle0' });
  await sleep(1500);
  const t = s => p.$eval(s, e => e.textContent);
  const brand = await p.$eval('#brand', e => { const r = e.getBoundingClientRect(); return { t: e.textContent, h: e.href, rel: e.rel, off: Math.abs(r.left + r.width / 2 - document.documentElement.clientWidth / 2) }; });
  check('Kopfzeile: Projektname mittig, Link zu GitHub', brand.t === 'ESP-MeshCore-Gateway' && brand.h.endsWith('/peterhagelhof7-cmd/esp-meshcore-gateway') && brand.rel === 'noopener' && brand.off < 2, JSON.stringify(brand));
  check('Firmware-Update: Links zu GitHub', (await p.$eval('#fwRel', e => e.href)).endsWith('/esp-meshcore-gateway/releases') && !!(await p.$('#fwRepo')));
  await p.screenshot({ path: (process.argv[2] || '.') + '/30_lite.png' });
  check('Board-Kennung V3 Lite', (await t('#fw_proj')) === 'MESHCORE-GW-HELTEC-V3-LITE');
  check('PSRAM: keiner angezeigt', (await t('#g_psram')) === '–', await t('#g_psram'));
  check('Heap mit größtem Block', (await t('#g_heap')).includes('größter Block 30 KB'), await t('#g_heap'));
  const views = await p.$$eval('[data-v]', e => e.map(x => x.dataset.v));
  for (const v of views) { await p.evaluate(v => document.querySelector('[data-v="' + v + '"]').click(), v); await sleep(900); }
  check('alle Reiter geöffnet', views.length > 3, views.join(','));
  check('Karten-Abschnitt ausgeblendet', await p.$eval('#mapSec', e => e.hidden));
  check('kein Pfad-Symbol (E53)', await p.$$eval('.pf', e => e.every(x => getComputedStyle(x).display === 'none')));
  check('keine Karten-Abfrage', !urls.some(u => u.includes('mapupload')));
  check('TX-Hinweis für V3', (await t('#fb_tx small')).startsWith('Heltec V3 ohne PA'), await p.evaluate(() => document.querySelector('#fb_tx small').textContent));
  check('Keine JS-Fehler', !errors.length, errors.join('; '));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'ALLE LITE-TESTS OK');
  process.exit(fails ? 1 : 0);
})();
