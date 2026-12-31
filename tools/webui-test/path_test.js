// Pfadansicht der Kanalnachrichten (E53) gegen den Mock:
//   python -I mock_server.py 8768   (eigenes Fenster)
//   $env:MOCK_PORT=8768; node path_test.js <ordner-fuer-screenshots> [osm]
// Kartenbilder werden abgefangen, damit der Test OpenStreetMap nicht belastet;
// mit "osm" laedt er sie echt (nur fuer eine Sichtpruefung).
const puppeteer = require('puppeteer-core');
const out = process.argv[2] || '.', real = process.argv[3] === 'osm';
let fails = 0;
const check = (n, ok, i = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + n + (i !== '' ? ' -> ' + i : '')); if (!ok) fails++; };
const sleep = ms => new Promise(r => setTimeout(r, ms));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
(async () => {
  const b = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const p = await b.newPage();
  const errors = [], tiles = [];
  let mode = 'ok';
  p.on('pageerror', e => errors.push(e.message));
  await p.setRequestInterception(true);
  p.on('request', r => {
    if (!r.url().includes('openstreetmap.org')) return r.continue();
    tiles.push({ url: r.url(), ref: r.headers().referer });
    if (mode === 'fail') return r.abort();
    return real ? r.continue() : r.respond({ status: 200, contentType: 'image/png', body: PNG });
  });
  await p.setViewport({ width: 1200, height: 900 });
  await p.goto('http://127.0.0.1:' + (process.env.MOCK_PORT || 8768) + '/', { waitUntil: 'networkidle0' });
  await p.evaluate(() => postForm('/api/channels', { action: 'add', kind: 'hashtag', name: '#test', key: '', scope: '' }));
  await p.click('nav a[data-v=channels]');
  const brand = await p.$eval('#brand', e => { const r = e.getBoundingClientRect(); return { t: e.textContent, h: e.href, rel: e.rel, off: Math.abs(r.left + r.width / 2 - document.documentElement.clientWidth / 2) }; });
  check('Kopfzeile: Projektname mittig, Link zu GitHub', brand.t === 'ESP-MeshCore-Gateway' && brand.h.endsWith('/peterhagelhof7-cmd/esp-meshcore-gateway') && brand.rel === 'noopener' && brand.off < 2, JSON.stringify(brand));
  check('Firmware-Update: Links zu GitHub', (await p.$eval('#fwRel', e => e.href)).endsWith('/esp-meshcore-gateway/releases') && !!(await p.$('#fwRepo')));
  const until = async (fn, ms = 20000) => { const s = Date.now(); while (Date.now() - s < ms) { if (await fn()) return true; await sleep(200); } return false; };
  const t = s => p.$eval(s, e => e.textContent);
  check('Symbol an jeder Nachricht', await until(async () => (await p.$$('#msgOut .pf')).length >= 4) &&
    await p.$$eval('#msgOut > div', d => d.filter(x => x.className === 'R' || x.className === 'T').every(x => x.querySelector('button.pf'))));
  check('Ohne Klick keine Anfrage an OpenStreetMap', tiles.length === 0);
  // Mock: Fall = (Sequenz + 1) % 4
  const open = async (k) => { await p.evaluate(async k => { const j = await (await fetch('/api/messages?since=0')).json();
      const l = j.lines.find(x => x.t === 'M' && (x.s + 1) % 4 === k); await pfOpen(l.s, 'Test'); }, k); await sleep(500); };
  const lines = () => p.$$eval('#pfMap svg line.on', l => l.map(x => x.getAttribute('stroke-dasharray')));
  const hops = i => p.$$eval('#pfWays .way', (w, i) => [...w[i].querySelectorAll('.hop')].map(h => h.textContent), i);

  await p.click('#msgOut .pf');
  check('Klick öffnet die Pfadansicht', await until(async () => p.$eval('#pfDlg', d => d.open)));
  await p.keyboard.press('Escape');
  check('Esc schließt', !(await p.$eval('#pfDlg', d => d.open)));

  await open(0);
  check('Zwei Wege, Reihenfolge Absender -> Gateway', JSON.stringify(await hops(0)) === JSON.stringify(['Absender', 'Kirchturm', 'Solar-Hof', 'Heltec Repeater']), JSON.stringify(await hops(0)));
  check('Anzahl Empfänge genannt', (await t('#pfInfo')).includes('7-mal') && (await t('#pfInfo')).includes('ersten 2'), await t('#pfInfo'));
  check('Karte: gewählter Weg durchgezogen', JSON.stringify(await lines()) === '["none","none"]', JSON.stringify(await lines()));
  check('Kacheln von OSM mit Referer', tiles.length > 0 && tiles.every(x => /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/.test(x.url) && x.ref), tiles.length + '');
  check('OSM-Quellenangabe', (await t('.osm')).includes('OpenStreetMap'));
  // Projektion: Kirchturm liegt nordwestlich vom Solar-Hof, alle Punkte im Bild
  const pts = await p.$$eval('#pfMap svg text', x => x.map(e => ({ n: e.textContent, x: +e.getAttribute('x'), y: +e.getAttribute('y') })));
  const K = pts.find(x => x.n.includes('Kirchturm')), S = pts.find(x => x.n.includes('Solar-Hof'));
  const box = await p.$eval('#pfMap', e => [e.clientWidth, e.clientHeight]);
  check('Lage der Punkte', K.x < S.x && K.y < S.y && pts.every(q => q.x > 0 && q.x < box[0] && q.y > 0 && q.y < box[1]), JSON.stringify(pts));
  // Gegenprobe der Projektion mit der OSM-Formel (Zoom 10)
  check('Mercator wie OSM', await p.evaluate(() => Math.floor(mercX(13.38) * 1024) === 550 && Math.floor(mercY(52.512) * 1024) ===
    Math.floor((1 - Math.asinh(Math.tan(52.512 * Math.PI / 180)) / Math.PI) / 2 * 1024)));
  if (real) await sleep(4000);
  await p.screenshot({ path: out + '/20_pfad.png' });
  await p.$$eval('#pfWays .way', w => w[1].click());
  check('Zweiter Weg: Lücke gestrichelt, Hinweis', (await lines()).includes('3 9') && (await t('#pfNote')).includes('1 Repeater dieses Wegs ohne'), await t('#pfNote'));
  const z = await p.evaluate(() => pfMap.z); await p.click('#pfIn');
  check('Zoom', (await p.evaluate(() => pfMap.z)) === z + 1);
  const r = await (await p.$('#pfMap')).boundingBox(), cx = await p.evaluate(() => pfMap.cx);
  await p.mouse.move(r.x + 300, r.y + 200); await p.mouse.down(); await p.mouse.move(r.x + 200, r.y + 200); await p.mouse.up();
  check('Verschieben', Math.abs((await p.evaluate(() => pfMap.cx)) - cx - 100 / (256 * 2 ** (z + 1))) < 1e-9);

  await open(1);
  check('Unbekannter Repeater: Kennung', (await hops(0))[2] === 'E5E5E5' && (await p.$$('.hop.unk')).length === 1);
  await open(2);
  check('1 Byte mehrdeutig: nicht geraten, nicht auf der Karte', (await hops(0))[1] === 'A1 (2 möglich)' && (await lines()).length === 0, JSON.stringify(await hops(0)));
  await open(3);
  check('Direkt gehört: 0 Hops', JSON.stringify(await hops(0)) === '["Absender","Heltec Repeater"]' && (await t('#pfWays')).includes('0 Hops'));

  // eigene Nachricht: Echo, Gateway vorn
  await p.evaluate(() => postForm('/api/channels/send', { idx: 0, text: 'Eigene' }));
  await p.evaluate(async () => { for (let since = 0, i = 0; i < 20; i++) { const j = await (await fetch('/api/messages?since=' + since)).json();
    const l = j.lines.find(x => x.t === 'S'); if (l) return pfOpen(l.s, 'Eigene'); since = j.next; await new Promise(r => setTimeout(r, 100)); } });
  await sleep(500);
  check('Eigene: Echo beginnt beim Gateway', JSON.stringify(await hops(0)) === '["Heltec Repeater","Solar-Hof"]' && (await t('#pfWays')).includes('Echo 1 · nach 730 ms'), await t('#pfWays'));
  await p.evaluate(() => pfOpen(99999, 'x')); await sleep(300);
  check('Kein Pfad: Meldung, keine Karte', (await t('#pfInfo')).includes('kein Pfad gespeichert') && await p.$eval('#pfMapBox', e => e.hidden));
  mode = 'fail'; await p.setCacheEnabled(false); await open(0);
  check('OSM nicht erreichbar: Hinweis, Linien bleiben', await until(async () => (await t('#pfNote')).includes('nicht erreichbar'), 5000) && (await lines()).length === 2);
  mode = 'ok'; await p.setViewport({ width: 390, height: 800 }); await open(0); if (real) await sleep(3000);
  await p.evaluate(() => pfDlg.close()); await p.screenshot({ path: out + '/22_kopf_handy.png' });
  check('Handy: Kopfzeile passt', await p.evaluate(() => document.querySelector('header').scrollWidth <= innerWidth));
  await open(0);
  check('Handy: nichts ragt heraus', await p.$eval('#pfDlg', d => d.scrollWidth <= d.clientWidth));
  await p.screenshot({ path: out + '/21_pfad_handy.png' });
  check('Keine JS-Fehler', !errors.length, errors.join('; '));
  await b.close();
  console.log(fails ? fails + ' FEHLER' : 'ALLE PFAD-TESTS OK');
  process.exit(fails ? 1 : 0);
})();
