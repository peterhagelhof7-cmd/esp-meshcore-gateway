// UI-Smoke-Test der Gateway-Weboberfläche gegen mock_server.py
const puppeteer = require('puppeteer-core');
const out = process.argv[2] || '.';
const sleep = ms => new Promise(r => setTimeout(r, ms));
let fails = 0;
const check = (name, ok, info = '') => { console.log((ok ? 'PASS ' : 'FAIL ') + name + (info ? ' -> ' + info : '')); if (!ok) fails++; };

// CLI-Befehl direkt über die API (wie die Konsole), wartet auf den Job
async function runCli(page, cmd) {
  return page.evaluate(async c => {
    const r = await fetch('/api/cli', { method: 'POST', body: new URLSearchParams({ cmd: c }) });
    const j = await r.json();
    for (let i = 0; i < 50; i++) {
      const q = await (await fetch('/api/cli/job?id=' + j.id)).json();
      if (q.done) return q.replies[0].reply;
      await new Promise(res => setTimeout(res, 100));
    }
  }, cmd);
}

(async () => {
  const browser = await puppeteer.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true });
  const page = await browser.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  // Bestätigungen annehmen, nur "erase" ablehnen (wird unten geprüft)
  page.on('dialog', d => {
    const m = d.message();
    console.log('DIALOG: ' + m.split('\n')[0]);
    if (m.includes('Löscht ALLE')) d.dismiss(); else d.accept();
  });
  await page.setViewport({ width: 1200, height: 900 });
  await page.goto('http://127.0.0.1:' + (process.env.MOCK_PORT || 8765) + '/', { waitUntil: 'networkidle0' });
  await sleep(1500);

  check('Status: Name gesetzt', (await page.$eval('#n_name', e => e.textContent)) === 'Heltec Repeater');
  check('Status: Laufzeit formatiert', (await page.$eval('#c_up', e => e.textContent)) === '1 h 2 min');
  // Akku am internen Stecker (E46): Standard im Mock = kein Akku
  const batTxt = () => page.$eval('#g_bat', e => e.textContent);
  check('Status: Akku-Zeile "kein AKKU" mit Grund', /^kein AKKU \(Spannung schwankt/.test(await batTxt()), await batTxt());
  const nbWait = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(250); } return false; };
  // Nachbarn (E34): Kennung, Alter, SNR in dB (Rohwert /4)
  const nbRows = () => page.$$eval('#nbBody tr', r => r.map(t => [...t.children].map(c => c.textContent)));
  check('Nachbarn: Tabelle aus "neighbors"', await nbWait(async () => JSON.stringify(await nbRows()) ===
        JSON.stringify([['AB12CD34', 'vor 2 min', '+12.25 dB'], ['EF56AB78', 'vor 1 h 6 min', '-3 dB']])), JSON.stringify(await nbRows()));
  const conBefore = await page.evaluate(async () => (await (await fetch('/api/console?since=0')).json()).lines.map(l => l.x).join('|'));
  check('Nachbarn: Abfrage nicht in der Konsole (quiet)', !conBefore.includes('neighbors'), conBefore.slice(-200));
  await page.click('#nbScan');
  check('Nachbarn: Suche gesendet, Countdown', await nbWait(async () => /Suche gesendet \(OK - Discover sent\).*noch \d+ s/.test(await page.$eval('#nbMsg', e => e.textContent))),
        await page.$eval('#nbMsg', e => e.textContent));
  check('Nachbarn: neuer Nachbar erscheint', await nbWait(async () => (await nbRows()).some(r => r[0] === '1F2E3D4C' && r[1] === 'vor 3 s' && r[2] === '+5 dB')), JSON.stringify(await nbRows()));
  check('Nachbarn: Button während der Suche gesperrt', await page.$eval('#nbScan', e => e.disabled));
  await page.screenshot({ path: out + '/01_status.png', fullPage: true });

  await page.click('nav a[data-v=console]');
  await sleep(1500);
  check('Konsole: Startmeldung sichtbar', (await page.$eval('#conOut', e => e.textContent)).includes('Gateway gestartet'));
  await page.type('#cliIn', 'neighbors');
  await page.keyboard.press('Enter');
  await sleep(1500);
  const con = await page.$eval('#conOut', e => e.innerText);
  check('Konsole: Befehl-Echo', con.includes('> neighbors'));
  check('Konsole: mehrzeilige Antwort', con.includes('AB12CD34') && con.includes('EF56AB78'));
  await page.click('#quick button');   // "ver"
  await sleep(1500);
  check('Konsole: Schnellbutton ver', (await page.$eval('#conOut', e => e.innerText)).includes('v1.17.1 (Build'));
  // Verlauf: Pfeil hoch holt letzten Befehl
  await page.focus('#cliIn');
  await page.keyboard.press('ArrowUp');
  check('Konsole: Verlauf ↑', (await page.$eval('#cliIn', e => e.value)) === 'ver', await page.$eval('#cliIn', e => e.value));
  await page.$eval('#cliIn', e => e.value = '');
  // Gefährlicher Befehl -> Bestätigungsdialog (abgelehnt), darf nicht gesendet werden
  await page.type('#cliIn', 'erase');
  await page.keyboard.press('Enter');
  await sleep(1200);
  check('Konsole: erase nach Ablehnung nicht gesendet', !(await page.$eval('#conOut', e => e.innerText)).includes('> erase'));
  await page.screenshot({ path: out + '/02_console.png' });

  // ---------- Fernkonsole (E42) ----------
  {
    const until = async (fn, ms = 8000) => { const s = Date.now(); while (Date.now() - s < ms) { if (await fn()) return true; await sleep(200); } return false; };
    const conTxt = () => page.$eval('#conOut', e => e.innerText);
    const send = async c => { await until(async () => !(await page.evaluate(() => rm.busy))); await page.$eval('#cliIn', e => e.value = ''); await page.type('#cliIn', c); await page.keyboard.press('Enter'); };
    check('Fernkonsole: Link auf offizielle CLI-Doku', (await page.$eval('#v_console a[href="https://docs.meshcore.io/cli_commands/"]', e => e.target)) === '_blank');
    const opts = await page.$$eval('#rmTarget option', o => o.map(x => x.textContent));
    check('Fernkonsole: Ziele aus Adverts', opts[0] === 'Dieses Gateway' && opts.some(t => t.startsWith('Solar-Hof · A1B2C3D4 · 2 Hops')) &&
          opts.some(t => t.includes('Vereinsheim') && t.includes('Room-Server')) && opts[opts.length - 1] === 'Schlüssel eingeben …', JSON.stringify(opts));
    check('Fernkonsole: lokal keine Passwortzeile', await page.$eval('#rmPass', e => e.hidden));
    const solar = 'a1b2c3d4' + '11'.repeat(28);
    await page.select('#rmTarget', solar);
    check('Fernkonsole: Ziel gewählt -> Passwort + Anmelden', !(await page.$eval('#rmPass', e => e.hidden)) && !(await page.$eval('#rmLogin', e => e.hidden)));
    // Gast-Anmeldung: CLI nicht erlaubt
    await page.type('#rmPass', 'gast');
    await page.click('#rmLogin');
    check('Fernkonsole: als Gast angemeldet', await until(async () => (await page.$eval('#rmState', e => e.textContent)).includes('als Gast angemeldet')),
          await page.$eval('#rmState', e => e.textContent));
    check('Fernkonsole: Passwortfeld geleert', (await page.$eval('#rmPass', e => e.value)) === '');
    await send('ver');
    check('Fernkonsole: Gast -> CLI abgelehnt', await until(async () => (await conTxt()).includes('CLI braucht das Admin-Passwort')));
    await page.click('#rmLogout');
    check('Fernkonsole: abgemeldet -> Dieses Gateway', await until(async () => (await page.$eval('#rmTarget', e => e.value)) === '' &&
          (await conTxt()).includes('[Solar-Hof] Fernkonsole beendet')));
    // Falsches Passwort
    await page.select('#rmTarget', 'c1d2e3f4' + '22'.repeat(28));
    await page.type('#rmPass', 'falsch');
    await page.click('#rmLogin');
    check('Fernkonsole: falsches Passwort -> keine Antwort', await until(async () => (await conTxt()).includes('[Kirchturm] keine Antwort (Passwort falsch')), (await conTxt()).slice(-200));
    check('Fernkonsole: danach nicht angemeldet', !(await page.$eval('#rmLogin', e => e.hidden)) && await page.$eval('#rmLogout', e => e.hidden));
    // Schlüssel von Hand: ungültig
    await page.select('#rmTarget', 'manual');
    check('Fernkonsole: Schlüsselfeld sichtbar', !(await page.$eval('#rmKey', e => e.hidden)));
    await page.type('#rmKey', 'b0a2');
    await page.click('#rmLogin');
    check('Fernkonsole: kurzer Schlüssel abgelehnt', await until(async () => (await conTxt()).includes('64 Hex-Zeichen')));
    // Schlüssel von Hand: Solar-Hof als Admin
    await page.$eval('#rmKey', e => e.value = '');
    await page.type('#rmKey', solar.toUpperCase());
    await page.type('#rmPass', 'adminpw');
    await page.click('#rmLogin');
    check('Fernkonsole: Admin per Schlüssel', await until(async () => (await page.$eval('#rmState', e => e.textContent)).includes('Solar-Hof (A1B2C3D4), als Admin angemeldet')),
          await page.$eval('#rmState', e => e.textContent));
    check('Fernkonsole: Platzhalter nennt Ziel', (await page.$eval('#cliIn', e => e.placeholder)).startsWith('Befehl an Solar-Hof'));
    await send('ver');
    check('Fernkonsole: Befehl + Antwort per Funk', await until(async () => { const c = await conTxt(); return c.includes('> [Solar-Hof] ver') && c.includes('[Solar-Hof] v1.18.0 (Build'); }), (await conTxt()).slice(-200));
    await send('get prv.key');
    check('Fernkonsole: Geheimnis nur in der Ansicht', await until(async () => (await conTxt()).includes('[Solar-Hof] > 9f9f')) &&
          (await page.evaluate(async () => (await (await fetch('/api/console?since=0')).json()).lines.every(l => !l.x.includes('9f9f9f9f')))));
    await send('stumm');
    check('Fernkonsole: keine Antwort -> Hinweis', await until(async () => (await conTxt()).includes('[Solar-Hof] keine Antwort (nochmal senden)')));
    await until(async () => !(await page.evaluate(() => rm.busy)));
    let dlg = '';
    const onDlg = d => { dlg = d.message(); };
    page.on('dialog', onDlg);
    await send('reboot');
    check('Fernkonsole: reboot fragt mit Ziel nach', await until(async () => dlg.startsWith('Ziel: Solar-Hof') && dlg.includes('Der Repeater startet neu')), dlg);
    await until(async () => (await conTxt()).includes('> [Solar-Hof] reboot'));
    await until(async () => !(await page.evaluate(() => rm.busy)));
    await send('erase');
    await sleep(1200);
    page.off('dialog', onDlg);
    check('Fernkonsole: erase abgelehnt, nicht gesendet', dlg.includes('Löscht ALLE') && !(await conTxt()).includes('> [Solar-Hof] erase'), dlg.split('\n')[0]);
    await page.screenshot({ path: out + '/02b_remote_console.png' });
    await page.click('#rmLogout');
    await until(async () => (await page.$eval('#rmTarget', e => e.value)) === '');
    await send('ver');
    check('Fernkonsole: danach wieder lokal', await until(async () => (await conTxt()).includes('v1.17.1 (Build')) && !(await page.evaluate(() => !!rm.con)));
  }

  await page.click('nav a[data-v=packets]');
  await sleep(2500);
  let n = await page.$$eval('#pktOut > div', d => d.length);
  check('Pakete: Zeilen vorhanden', n > 10, n + ' Zeilen');
  await page.type('#pktFilter', 'ADVERT');
  await sleep(300);
  const txt = await page.$$eval('#pktOut > div', d => d.map(x => x.innerText));
  check('Pakete: Filter ADVERT', txt.length > 0 && txt.every(t => t.includes('ADVERT')), txt.length + ' Zeilen');
  check('Pakete: RX/TX-Präfix', txt.some(t => t.includes('RX len=')) && txt.some(t => t.includes('TX len=')));
  await page.click('#pktRx');
  await sleep(300);
  const txOnly = await page.$$eval('#pktOut > div', d => d.map(x => x.innerText));
  check('Pakete: nur TX', txOnly.length > 0 && txOnly.every(t => t.includes('TX ')));
  await page.screenshot({ path: out + '/03_packets.png' });

  // ---------- Kanäle ----------
  {
    const t = async sel => page.$eval(sel, e => e.textContent);
    const until = async (fn, ms = 6000) => { const s = Date.now(); while (Date.now() - s < ms) { if (await fn()) return true; await sleep(150); } return false; };
    await page.click('nav a[data-v=channels]');
    check('Kanäle: leer + Senden gesperrt', await until(async () => !(await page.$eval('#chEmpty', e => e.hidden)) && await page.$eval('#msgText', e => e.disabled)));
    check('Kanäle: Scope mit rhein-main vorbelegt', (await page.$eval('#chScope', e => e.value)) === 'rhein-main');
    // Hashtag mit Großbuchstaben -> wird klein + # vorangestellt (ohne Scope)
    await page.$eval('#chScope', e => e.value = '');
    await page.select('#chKind', 'hashtag');
    await page.type('#chName', 'Test');
    await page.click('#chAdd');
    check('Kanäle: #test angelegt', await until(async () => (await page.$$eval('#chBody tr td:first-child', d => d.map(x => x.textContent))).includes('#test')));
    const testHash = await page.$$eval('#chBody tr', rows => rows.map(r => [...r.children].map(c => c.textContent)).find(r => r[0] === '#test')[3]);
    check('Kanäle: #test Hash d9 (= sha256-Ableitung)', testHash === 'd9', testHash);
    // Duplikat abgelehnt
    await page.type('#chName', '#test');
    await page.click('#chAdd');
    check('Kanäle: Duplikat abgelehnt', await until(async () => (await t('#chMsg')).includes('existiert schon')), await t('#chMsg'));
    await page.$eval('#chName', e => e.value = '');
    // Ungültiger Hashtag
    await page.type('#chName', '#Grüße');
    await page.click('#chAdd');
    check('Kanäle: Umlaut im Hashtag abgelehnt', await until(async () => (await t('#chMsg')).includes('nur a-z')), await t('#chMsg'));
    await page.$eval('#chName', e => e.value = '');
    // Privat mit Hex-Schlüssel + Scope
    await page.select('#chKind', 'private');
    check('Kanäle: Schlüsselfeld nur bei privat', await page.$eval('#chKeyBox', e => e.style.display !== 'none'));
    await page.type('#chName', 'sensormeter');
    await page.type('#chKey', '00112233445566778899aabbccddeeff');
    check('Kanäle: Scope nach Anlegen wieder vorbelegt', (await page.$eval('#chScope', e => e.value)) === 'rhein-main');
    await page.click('#chAdd');
    check('Kanäle: privat angelegt', await until(async () => (await page.$$eval('#chBody tr', r => r.length)) === 2));
    // Public
    await page.select('#chKind', 'public');
    await page.click('#chAdd');
    await until(async () => (await page.$$eval('#chBody tr', r => r.length)) === 3);
    const pubHash = await page.$$eval('#chBody tr', rows => rows.map(r => [...r.children].map(c => c.textContent)).find(r => r[0] === 'Public')[3]);
    check('Kanäle: Public Hash 11', pubHash === '11', pubHash);
    // Schlüssel des privaten Kanals anzeigen
    await page.$$eval('#chBody tr', rows => rows.find(r => r.children[0].textContent === 'sensormeter').querySelector('button.chip').click());
    const keyShown = await page.$$eval('#chBody tr', rows => rows.find(r => r.children[0].textContent === 'sensormeter').children[4].textContent);
    // Hex wie in der MeshCore-App, Base64 nur als Zusatz (Nutzer hielt Base64 für einen anderen Schlüssel)
    check('Kanäle: Schlüssel als Hex (wie App) + Base64', keyShown === '00112233445566778899aabbccddeeffBase64: ABEiM0RVZneImaq7zN3u/w==', keyShown);
    // Nachricht senden + Empfang
    await page.select('#msgCh', '1');
    check('Kanäle: Hinweis nennt Scope', (await t('#msgHint')).includes('rhein-main'), await t('#msgHint'));
    await page.type('#msgText', 'Hallo vom Gateway');
    await page.keyboard.press('Enter');
    check('Kanäle: gesendete Nachricht sichtbar', await until(async () => (await t('#msgOut')).includes('sensormeter  Heltec Repeater: Hallo vom Gateway')), (await t('#msgOut')).slice(-200));
    check('Kanäle: empfangene Nachricht mit SNR/Hops', await until(async () => /#test  Funker\d: Hallo Nr\. \d+  \(2 Hops, SNR 6\.5 dB\)/.test(await t('#msgOut'))));
    await page.screenshot({ path: out + '/08_channels.png', fullPage: true });
  }

  // ---------- Sensormeter ----------
  {
    const t = async sel => page.$eval(sel, e => e.textContent);
    const until = async (fn, ms = 8000) => { const s = Date.now(); while (Date.now() - s < ms) { if (await fn()) return true; await sleep(200); } return false; };
    const rows = sel => page.$$eval(sel + ' tr', r => r.map(x => [...x.children].map(c => c.textContent)));
    const setVal = (sel, v) => page.$eval(sel, (e, v) => { e.value = v; e.dispatchEvent(new Event('input')); e.dispatchEvent(new Event('change')); }, v);
    await page.click('nav a[data-v=sm]');
    check('SM: leer', await until(async () => !(await page.$eval('#smDevEmpty', e => e.hidden))));
    // Echtes Sensormeter im LAN (live, 2026-10-14 erreichbar)
    await setVal('#sdName', 'Büro');
    await setVal('#sdHost', '10.10.0.148');
    await page.click('#sdSave');
    check('SM: echtes Gerät online mit Temperatur', await until(async () => {
      const r = await rows('#smDevBody'); return r.length === 2 && r[0][2].startsWith('✓') && /Temperatur \d+(\.\d)?°C/.test(r[0][3]);
    }, 15000), JSON.stringify(await rows('#smDevBody')));
    // Simuliertes heißes Gerät mit Passwort
    await setVal('#sdName', 'Heizraum');
    await setVal('#sdHost', 'sim-hot');
    await setVal('#sdUser', 'admin');
    await setVal('#sdPass', 'geheim');
    await page.click('#sdSave');
    check('SM: zweites Gerät', await until(async () => (await rows('#smDevBody')).length === 3));
    // Ungültige Adresse
    await setVal('#sdName', 'Kaputt');
    await setVal('#sdHost', 'bad host');
    await page.click('#sdSave');
    check('SM: ungültige Adresse abgelehnt', await until(async () => (await t('#sdMsg')).includes('Adresse ungültig')), await t('#sdMsg'));
    await page.click('#sdCancel').catch(() => {});
    await setVal('#sdName', ''); await setVal('#sdHost', '');
    // Passwort maskiert + bleibt beim Bearbeiten erhalten
    const cfg1 = await page.evaluate(async () => (await (await fetch('/api/sm')).json()).config);
    check('SM: Passwort maskiert', cfg1.devices[1].pass === '***');
    // Regel: Heizraum Temperatur > 30 -> ALARM in Kanal "sensormeter" (idx 1)
    await page.select('#srDev', '1');
    await until(async () => (await page.$$eval('#srPath option', o => o.map(x => x.value))).includes('sensor1.temperature'));
    await page.select('#srPath', 'sensor1.temperature');
    await setVal('#srThr', '30');
    await page.select('#srCh', 'sensormeter');
    await page.click('#srSave');
    check('SM: Regel ALARM', await until(async () => { const r = await rows('#smRuleBody'); return r.length === 1 && r[0][3].startsWith('ALARM'); }), JSON.stringify(await rows('#smRuleBody')));
    check('SM: Meldung im Log', await until(async () => (await t('#smLog')).includes('sensormeter -> ALARM Heizraum: Temperatur 35°C (>30°C)')), (await t('#smLog')).slice(-160));
    // Regel 2: Büro > 50 -> normal, dann Test-Button
    await page.select('#srDev', '0');
    await until(async () => (await page.$$eval('#srPath option', o => o.length)) > 0);
    await page.select('#srPath', 'sensor1.temperature');
    await setVal('#srThr', '50');
    await setVal('#srText', 'Büro zu warm: {value}{unit}');
    await page.click('#srSave');
    check('SM: Regel 2 normal', await until(async () => { const r = await rows('#smRuleBody'); return r.length === 2 && r[1][3].startsWith('normal'); }), JSON.stringify(await rows('#smRuleBody')));
    await page.$$eval('#smRuleBody tr', r => r[1].querySelector('button').click());   // Test
    check('SM: Test-Button ohne Kanal -> Fehler', await until(async () => (await t('#srMsg')).includes('kein gültiger Kanal')), await t('#srMsg'));
    // Standardkanal setzen -> Test geht
    await page.select('#ssCh', '#test');
    check('SM: Einstellung als ungespeichert markiert', (await t('#ssMsg')) === 'ungespeichert');
    await sleep(3500);   // ein Aktualisierungszyklus darf die Auswahl nicht zurücksetzen
    check('SM: ungespeicherte Auswahl bleibt', (await page.$eval('#ssCh', e => e.value)) === '#test');
    await page.click('#ssSave');
    await until(async () => (await t('#ssMsg')) === 'Gespeichert');
    await until(async () => (await rows('#smRuleBody')).length === 2);
    await page.$$eval('#smRuleBody tr', r => r[1].querySelector('button').click());
    const alarmCount = s => (s.match(/ALARM Heizraum/g) || []).length;
    check('SM: Speichern sendet anstehenden Alarm NICHT erneut', alarmCount(await t('#smLog')) === 1, String(alarmCount(await t('#smLog'))));
    check('SM: Log nennt behaltene Zustände', (await t('#smLog')).includes('Regeln mit Zustand behalten'));
    check('SM: Test mit eigenem Text -> TEST-Präfix', await until(async () => /#test -> TEST Büro zu warm: \d+(\.\d)?°C/.test(await t('#smLog'))), (await t('#smLog')).slice(-160));
    // Gerät bearbeiten ohne Passwortänderung -> Passwort bleibt
    await page.$$eval('#smDevBody tr', r => r[1].querySelectorAll('button')[1].click());
    check('SM: Bearbeiten-Formular', (await page.$eval('#sdPass', e => e.value)) === '***');
    await setVal('#sdInt', '30');
    await page.click('#sdSave');
    await until(async () => (await t('#sdMsg')) === 'Gerät gespeichert');
    const kept = await page.evaluate(async () => { const r = await fetch('/api/sm'); return (await r.json()).config.devices[1]; });
    check('SM: Intervall geändert, Passwort weiter gesetzt', kept.intervalS === 30 && kept.pass === '***', JSON.stringify(kept));
    // Pseudo-Gerät „Gateway (intern)“ (E30): feste letzte Zeile, Regel auf Chiptemperatur
    const devRows = await rows('#smDevBody');
    check('SM: Gateway-intern-Zeile mit Chiptemperatur', devRows.length === 3 && devRows[2][0] === 'Gateway (intern)' &&
          /Chiptemperatur 52\.3°C/.test(devRows[2][3]), JSON.stringify(devRows[2]));
    check('Status: Chiptemperatur angezeigt', (await t('#g_chip')) === '52.3 °C', await t('#g_chip'));
    // Akku (E46): ohne Akku kein Messwert für Regeln, mit Akku Spannung + Prozent + Regel-Messwert
    check('Akku: ohne Akku kein Regel-Messwert', !devRows[2][3].includes('Akku'), devRows[2][3]);
    await page.evaluate(() => fetch('/mock/battery?state=present'));
    check('Akku: "AKKU vorhanden" mit Spannung und Prozent', await until(async () =>
          (await t('#g_bat')) === 'AKKU vorhanden · 3,92 V (ca. 66 %)', 10000), await t('#g_bat'));
    await page.evaluate(() => fetch('/mock/battery?state=checking'));
    check('Akku: "wird geprüft …" vor der ersten Entscheidung', await until(async () => (await t('#g_bat')) === 'wird geprüft …', 10000), await t('#g_bat'));
    // E48: ruhig hoch = "kein AKKU oder voll geladen", Einstellung "nein" = aus
    await page.evaluate(() => fetch('/mock/battery?state=full_or_none'));
    check('Akku: "kein AKKU oder voll geladen" mit Spannung und Hinweis', await until(async () =>
          (await t('#g_bat')) === 'kein AKKU oder voll geladen · 4,26 V (ruhig; Einstellung unter System → Akku)', 10000), await t('#g_bat'));
    await page.evaluate(() => fetch('/mock/battery?state=off'));
    check('Akku: Einstellung "nein" -> "kein AKKU (Einstellung)"', await until(async () => (await t('#g_bat')) === 'kein AKKU (Einstellung)', 10000), await t('#g_bat'));
    await page.evaluate(() => fetch('/mock/battery?state=present'));
    await until(async () => /^AKKU vorhanden/.test(await t('#g_bat')), 10000);
    check('Status: Heap mit Tiefststand', (await t('#g_heap')) === '176 KB (Tiefststand 146 KB)', await t('#g_heap'));
    check('Status: PSRAM belegt/gesamt/min', (await t('#g_psram')) === '290 von 2048 KB belegt (14 %, frei min. 1709 KB)', await t('#g_psram'));
    await page.select('#srDev', '100');
    await until(async () => (await page.$$eval('#srPath option', o => o.map(x => x.value))).includes('gateway.chipTemp'));
    check('Akku: Regel-Messwert gateway.battery mit Akku wählbar', await until(async () =>
          (await page.$$eval('#srPath option', o => o.map(x => x.value))).includes('gateway.battery'), 10000),
          JSON.stringify(await page.$$eval('#srPath option', o => o.map(x => x.value))));
    await page.select('#srPath', 'gateway.chipTemp');
    await setVal('#srThr', '40');
    await setVal('#srText', '');
    await page.select('#srCh', 'sensormeter');
    await page.click('#srSave');
    check('SM: Regel auf Gateway intern -> ALARM', await until(async () => { const r = await rows('#smRuleBody'); return r.length === 3 && r[2][0].startsWith('Gateway (intern)') && r[2][3].startsWith('ALARM'); }),
          JSON.stringify(await rows('#smRuleBody')));
    check('SM: Meldung Chiptemperatur im Log', await until(async () => (await t('#smLog')).includes('sensormeter -> ALARM Gateway: Chiptemperatur 52.3°C (>40°C)')), (await t('#smLog')).slice(-160));
    await page.screenshot({ path: out + '/10_sensormeter.png', fullPage: true });
    // Gerät 0 löschen -> Regel 2 (Büro) weg, Regel 1 zeigt jetzt auf Gerät 0
    await page.$$eval('#smDevBody tr', r => r[0].querySelectorAll('button')[2].click());
    check('SM: Gerät gelöscht + Regel umnummeriert', await until(async () => {
      const c = await page.evaluate(async () => (await (await fetch('/api/sm')).json()).config);
      return c.devices.length === 1 && c.rules.length === 2 && c.rules[0].device === 0 && c.rules[1].device === 100 && c.devices[0].name === 'Heizraum';
    }));

    // Kanal-Zuordnung per Name (E24): Kanal löschen -> Regel zeigt "fehlt",
    // Kanal (auch an anderer Platznummer) neu anlegen -> Regel funktioniert wieder.
    await page.click('nav a[data-v=channels]');
    await until(async () => (await page.$$eval('#chBody tr', r => r.length)) === 3);
    await page.$$eval('#chBody tr', rows => rows.find(r => r.children[0].textContent === 'sensormeter').querySelectorAll('button.chip')[1].click());
    await until(async () => (await page.$$eval('#chBody tr', r => r.length)) === 2);
    await page.click('nav a[data-v=sm]');
    check('SM: gelöschter Kanal als "fehlt" markiert', await until(async () => (await rows('#smRuleBody'))[0][2] === 'sensormeter (fehlt!)'), JSON.stringify(await rows('#smRuleBody')));
    await page.$$eval('#smRuleBody tr', r => r[0].querySelector('button').click());   // Test
    check('SM: Test ohne Kanal -> Fehler', await until(async () => (await t('#srMsg')).includes('kein gültiger Kanal')), await t('#srMsg'));
    await page.click('nav a[data-v=channels]');
    await page.select('#chKind', 'hashtag');
    await page.$eval('#chName', e => e.value = 'platzhalter');   // belegt den alten Platz
    await page.click('#chAdd');
    await until(async () => (await page.$$eval('#chBody tr', r => r.length)) === 3);
    await page.select('#chKind', 'private');
    await page.$eval('#chName', e => e.value = 'sensormeter');
    await page.$eval('#chKey', e => e.value = '00112233445566778899aabbccddeeff');
    await page.click('#chAdd');
    await until(async () => (await page.$$eval('#chBody tr', r => r.length)) === 4);
    await page.click('nav a[data-v=sm]');
    check('SM: Regel findet neu angelegten Kanal per Name', await until(async () => (await rows('#smRuleBody'))[0][2] === 'sensormeter'), JSON.stringify(await rows('#smRuleBody')));
    await page.$$eval('#smRuleBody tr', r => r[0].querySelector('button').click());
    check('SM: Test geht wieder in "sensormeter" (nicht in den Platzhalter)', await until(async () => {
      const log = await t('#smLog'); return log.includes('sensormeter -> TEST Heizraum') && !log.includes('#platzhalter ->');
    }), (await t('#smLog')).slice(-160));
    // Platzhalter wieder entfernen (Backup-Test erwartet 3 Kanäle)
    await page.click('nav a[data-v=channels]');
    await page.$$eval('#chBody tr', rows => rows.find(r => r.children[0].textContent === '#platzhalter').querySelectorAll('button.chip')[0].click());
    await until(async () => (await page.$$eval('#chBody tr', r => r.length)) === 3);

    // ---------- Aktiv bis bestätigt (E39) ----------
    await page.click('nav a[data-v=sm]');
    await until(async () => (await rows('#smRuleBody')).length === 2);
    check('ACK: Abschnitt anfangs versteckt', await page.$eval('#ackSec', e => e.hidden));
    await page.select('#srDev', '0');
    await until(async () => (await page.$$eval('#srPath option', o => o.map(x => x.value))).includes('sensor1.humidity'));
    await page.select('#srPath', 'sensor1.humidity');
    await setVal('#srThr', '40');
    await setVal('#srText', '');
    await page.select('#srCh', 'sensormeter');
    await page.$eval('#srAck', e => { e.checked = true; });
    await page.click('#srSave');
    check('ACK: Regel mit Haken gespeichert', await until(async () => {
      const c = await page.evaluate(async () => (await (await fetch('/api/sm')).json()).config); return c.rules.length === 3 && c.rules[2].ackRequired === true; }));
    check('ACK: Formular nach Speichern ohne Haken', !(await page.$eval('#srAck', e => e.checked)));
    let ackLog = '';
    check('ACK: erste Meldung mit Nummer', await until(async () => /sensormeter -> \[ACK \d+\] ALARM Heizraum: /.test(ackLog = await t('#smLog'))), ackLog.slice(-200));
    const ackId = ((await t('#smLog')).match(/sensormeter -> \[ACK (\d+)\] ALARM Heizraum/) || [])[1];
    check('ACK: Regelzeile „bis ACK“ + „ACK n offen“', await until(async () => {
      const r = (await rows('#smRuleBody'))[2] || []; return (r[1] || '').endsWith('bis ACK') && (r[3] || '').includes('ACK ' + ackId + ' offen'); }), JSON.stringify((await rows('#smRuleBody'))[2]));
    check('ACK: offene Bestätigung gelistet', await until(async () => !(await page.$eval('#ackSec', e => e.hidden)) && (await rows('#ackBody')).length === 1 &&
      (await rows('#ackBody'))[0][0] === ackId && (await rows('#ackBody'))[0][4] === '0 von 3'), JSON.stringify(await rows('#ackBody')));
    await page.$$eval('#smRuleBody tr', r => r[2].querySelectorAll('button')[1].click());   // bearbeiten
    check('ACK: Bearbeiten lädt Haken', await page.$eval('#srAck', e => e.checked));
    await page.click('#srCancel');
    await page.evaluate(() => fetch('/api/mock/ackrepeat', { method: 'POST' }));
    check('ACK: Wiederholung WDH 1/3', await until(async () => (await t('#smLog')).includes('sensormeter -> [ACK ' + ackId + '] WDH 1/3: ALARM Heizraum')), (await t('#smLog')).slice(-200));
    check('ACK: Zähler 1 von 3', await until(async () => ((await rows('#ackBody'))[0] || [])[4] === '1 von 3'), JSON.stringify(await rows('#ackBody')));
    const chanMsg = text => page.evaluate(x => fetch('/api/mock/chanmsg', { method: 'POST', body: new URLSearchParams({ channel: 'sensormeter', text: x }) }), text);
    await chanMsg('Peter: ACK 98');
    check('ACK: falsche Nummer -> nichts Offenes', await until(async () => (await t('#smLog')).includes('"ACK 98" von Peter - nichts Offenes dazu')), (await t('#smLog')).slice(-200));
    await chanMsg('Peter: ack, schau ich mir an');
    await sleep(600);
    check('ACK: Satz mit „ack“ bestätigt nicht', (await rows('#ackBody')).length === 1);
    await chanMsg('Peter: @[Heltec Repeater] ack ' + ackId);
    check('ACK: Antwort im Kanal bestätigt + Rückmeldung', await until(async () => (await t('#smLog')).includes('sensormeter -> ACK ' + ackId + ' bestätigt (Peter)')), (await t('#smLog')).slice(-200));
    check('ACK: Abschnitt wieder weg, Regel ohne „offen“', await until(async () => await page.$eval('#ackSec', e => e.hidden) &&
      !((await rows('#smRuleBody'))[2][3] || '').includes('offen')), JSON.stringify((await rows('#smRuleBody'))[2]));
    // Neuer Alarm (Grenzwert geändert = neue Regel) -> per Weboberfläche bestätigen
    await page.$$eval('#smRuleBody tr', r => r[2].querySelectorAll('button')[1].click());
    await setVal('#srThr', '41');
    await page.click('#srSave');
    check('ACK: neuer Alarm, neue Nummer', await until(async () => (await rows('#ackBody')).length === 1 && (await rows('#ackBody'))[0][0] !== ackId), JSON.stringify(await rows('#ackBody')));
    const ackId2 = (await rows('#ackBody'))[0][0];
    await page.$$eval('#ackBody tr', r => r[0].querySelector('button').click());
    check('ACK: Web-Bestätigung + Rückmeldung in den Kanal', await until(async () => (await t('#smLog')).includes('sensormeter -> ACK ' + ackId2 + ' bestätigt (Web)') &&
      await page.$eval('#ackSec', e => e.hidden)), (await t('#smLog')).slice(-200));
    await page.screenshot({ path: out + '/11_ack.png', fullPage: true });

    // ---------- Zabbix-Kennung am Gateway (E41) ----------
    const chanIn = (ch, x) => page.evaluate((ch, x) => fetch('/api/mock/chanmsg', { method: 'POST', body: new URLSearchParams({ channel: ch, text: x }) }), ch, x);
    const ssSave = async () => { await page.$eval('#ssMsg', e => e.textContent = ''); await page.click('#ssSave'); await until(async () => /Gespeichert|wählen/.test(await t('#ssMsg'))); return t('#ssMsg'); };
    const newAlarm = async thr => {   // Grenzwert ändern = neue Regel = neuer Alarm
      await page.$$eval('#smRuleBody tr', r => r[2].querySelectorAll('button')[1].click());
      await setVal('#srThr', String(thr)); await page.click('#srSave');
      await until(async () => (await rows('#ackBody')).length === 1);
      return (await rows('#ackBody'))[0][0];
    };
    check('ZBX: Kennung anfangs aus, Zusatzfelder versteckt', (await page.$eval('#ssZbx', e => e.value)) === '0' && await page.$eval('#ssZbxChBox', e => e.hidden) && await page.$eval('#ssHbBox', e => e.hidden));
    await setVal('#ssMax', '40');
    await page.select('#ssZbx', '1');
    check('ZBX: „im Alarmtext“ zeigt Lebenszeichen, kein Kanalfeld', await page.$eval('#ssZbxChBox', e => e.hidden) && !(await page.$eval('#ssHbBox', e => e.hidden)));
    check('ZBX: Modus 1 gespeichert', (await ssSave()) === 'Gespeichert');
    let zid = await newAlarm(42);
    check('ZBX: Kennung im Alarmtext mit Quelle, Wert, ACK-Nr', await until(async () => new RegExp('sensormeter -> \\[ACK ' + zid + '\\] ALARM Heizraum: Feuchte 45% \\(>42%\\) #Z1;R[0-9a-f]{4};A;45;' + zid).test(await t('#smLog'))), (await t('#smLog')).slice(-220));
    await chanIn('sensormeter', 'Peter: @[Anderes-GW] ACK ' + zid);
    await sleep(600);
    check('ZBX: ACK an anderes Gateway wird ignoriert', (await rows('#ackBody')).length === 1 && !(await t('#smLog')).includes('ACK ' + zid + ' bestätigt'));
    await page.$$eval('#ackBody tr', r => r[0].querySelector('button').click());
    await until(async () => await page.$eval('#ackSec', e => e.hidden));
    await page.select('#ssZbx', '2');
    check('ZBX: „eigener Kanal“ zeigt Kanalauswahl', !(await page.$eval('#ssZbxChBox', e => e.hidden)));
    check('ZBX: ohne Zabbix-Kanal abgelehnt', (await ssSave()).includes('Zabbix-Kanal wählen'), await t('#ssMsg'));
    await page.select('#ssZbxCh', '#test');
    check('ZBX: Modus 2 mit #test gespeichert', (await ssSave()) === 'Gespeichert');
    zid = await newAlarm(43);
    check('ZBX: Alarmkanal ohne Kennung', await until(async () => (await t('#smLog')).includes('sensormeter -> [ACK ' + zid + '] ALARM Heizraum: Feuchte 45% (>43%)\n') ||
      new RegExp('sensormeter -> \\[ACK ' + zid + '\\] ALARM Heizraum: Feuchte 45% \\(>43%\\)(?! #Z1)').test(await t('#smLog'))), (await t('#smLog')).slice(-300));
    check('ZBX: Kopie mit Kennung im Zabbix-Kanal', await until(async () => new RegExp('#test -> \\[ACK ' + zid + '\\] ALARM Heizraum: Feuchte 45% \\(>43%\\) #Z1;').test(await t('#smLog'))), (await t('#smLog')).slice(-300));
    await chanIn('#test', 'Zbx-RX: @[Heltec Repeater] ACK ' + zid);
    check('ZBX: gezieltes ACK im Zabbix-Kanal bestätigt', await until(async () => (await t('#smLog')).includes('#test -> ACK ' + zid + ' bestätigt (Zbx-RX)') && await page.$eval('#ackSec', e => e.hidden)), (await t('#smLog')).slice(-200));
    await page.select('#ssZbx', '0');
    await ssSave();

    // ---------- Zabbix-Weiterleitung (Empfänger, E41) ----------
    const zbStat = async () => (await page.evaluate(async () => (await (await fetch('/api/zbx')).json()).status));
    const zbSave = async () => { await page.$eval('#zbMsg', e => e.textContent = ''); await page.click('#zbSave'); await until(async () => (await t('#zbMsg')) !== ''); return t('#zbMsg'); };
    check('ZBX-RX: anfangs aus, Status versteckt', !(await page.$eval('#zbEn', e => e.checked)) && await page.$eval('#zbStat', e => e.hidden));
    await page.$eval('#zbEn', e => { e.checked = true; e.dispatchEvent(new Event('input')); });
    check('ZBX-RX: ohne Server abgelehnt', (await zbSave()) === 'Zabbix-Server fehlt', await t('#zbMsg'));
    await setVal('#zbSrv', 'offline');
    check('ZBX-RX: gespeichert', (await zbSave()) === 'Gespeichert');
    await chanIn('sensormeter', 'Remote-GW: [ACK 5] ALARM Halle: Temperatur 31°C (>30°C) #Z1;R1234;A;31;5');
    check('ZBX-RX: Zabbix nicht erreichbar -> wartet, kein ACK', await until(async () => { const s = await zbStat(); return s.pending === 1 && s.acks === 0 && s.lastError.startsWith('keine Verbindung'); }), JSON.stringify(await zbStat()));
    check('ZBX-RX: kein ACK im Kanal', !(await t('#smLog')).includes('@[Remote-GW] ACK 5'));
    await setVal('#zbSrv', '192.168.1.20');
    await zbSave();
    check('ZBX-RX: nach Korrektur übergeben, Host = Gateway-Name', await until(async () => (await t('#smLog')).includes('Zabbix <- remote-gw meshcore.event: {"src": "R1234", "ev": "A", "state": "ALARM", "value": 31.0, "ack": 5')), (await t('#smLog')).slice(-300));
    check('ZBX-RX: ACK erst nach Annahme durch Zabbix', await until(async () => (await t('#smLog')).includes('sensormeter -> @[Remote-GW] ACK 5')), (await t('#smLog')).slice(-200));
    check('ZBX-RX: Zähler', await until(async () => { const s = await zbStat(); return s.forwarded === 1 && s.acks === 1 && s.pending === 0; }), JSON.stringify(await zbStat()));
    await chanIn('sensormeter', 'Unbekannt-GW: ALARM x #Z1;R0001;A;1;7');
    check('ZBX-RX: Zabbix lehnt Host ab -> kein ACK, Fehler', await until(async () => { const s = await zbStat(); return s.rejected === 1 && s.lastError.includes('unbekannt-gw'); }) &&
      !(await t('#smLog')).includes('@[Unbekannt-GW] ACK 7'), JSON.stringify(await zbStat()));
    await chanIn('sensormeter', 'Peter: hallo zusammen');
    await sleep(500);
    check('ZBX-RX: Nachricht ohne Kennung nicht weitergeleitet', (await zbStat()).received === 2, JSON.stringify(await zbStat()));
    await setVal('#zbCh', '#test');
    await zbSave();
    await chanIn('sensormeter', 'Remote-GW: ALARM y #Z1;R1234;A;32;');
    await sleep(500);
    check('ZBX-RX: Kanalfilter', (await zbStat()).received === 2, JSON.stringify(await zbStat()));
    await page.click('#zbTest');
    check('ZBX-RX: Testwert angenommen', await until(async () => (await t('#zbStat')).includes('OK: heltec-repeater / meshcore.rx.heartbeat angenommen'), 8000), await t('#zbStat'));
    const bkZ = await page.evaluate(async () => (await (await fetch('/api/backup/extra')).json()).zabbix);
    check('ZBX-RX: im Backup', bkZ && bkZ.server === '192.168.1.20' && bkZ.channels === '#test' && bkZ.enabled === true, JSON.stringify(bkZ));
    // Eigene Alarme dieses Geräts gehen direkt an Zabbix, ACK lokal (kein Funk an sich selbst)
    await setVal('#zbCh', '');
    await zbSave();
    await page.select('#ssZbx', '1');
    await ssSave();
    const fwdBefore = (await zbStat()).forwarded;
    await page.$$eval('#smRuleBody tr', r => r[2].querySelectorAll('button')[1].click());
    await setVal('#srThr', '44'); await page.click('#srSave');
    check('ZBX-eigen: eigener Alarm an Zabbix (Host = eigener Name)', await until(async () => (await t('#smLog')).includes('Zabbix <- heltec-repeater meshcore.event')) &&
      (await zbStat()).forwarded === fwdBefore + 1, (await t('#smLog')).slice(-300));
    check('ZBX-eigen: lokal bestätigt + Rückmeldung in den Kanal', await until(async () => /sensormeter -> ACK \d+ bestätigt \(Zabbix\)/.test(await t('#smLog')) &&
      await page.$eval('#ackSec', e => e.hidden)), (await t('#smLog')).slice(-300));
    check('ZBX-eigen: kein Funk-ACK an sich selbst', !(await t('#smLog')).includes('-> @[Heltec Repeater] ACK'));
    await page.select('#ssZbx', '0');
    await ssSave();
    await page.screenshot({ path: out + '/13_zabbix.png', fullPage: true });
    await page.$eval('#zbEn', e => { e.checked = false; e.dispatchEvent(new Event('input')); });
    await setVal('#zbCh', '');
    await zbSave();
    // Sendelimit bleibt bei 40: der Mock zählt die Stunde nicht zurück, der Ping-Test braucht noch Luft

    await page.$$eval('#smRuleBody tr', r => r[2].querySelectorAll('button')[2].click());   // Regel wieder löschen
    await until(async () => (await rows('#smRuleBody')).length === 2);

    // ---------- Ping-Check (E25), Alarmkanal = #test ----------
    await page.click('nav a[data-v=sm]');
    check('Tab heißt Überwachung', (await page.$eval('nav a[data-v=sm]', e => e.textContent)) === 'Überwachung');
    check('Ping: leer', await until(async () => !(await page.$eval('#pgEmpty', e => e.hidden))));
    await setVal('#pgHost', '10.10.0.148');
    await page.click('#pgSave');
    check('Ping: Bezeichner Pflicht', (await t('#pgMsg')).includes('Bezeichner'), await t('#pgMsg'));
    await setVal('#pgName', 'Sensormeter Büro');
    await setVal('#pgThr', '5');
    await page.click('#pgSave');
    check('Ping: Schwellwert < 10 s abgelehnt', await until(async () => (await t('#pgMsg')).includes('Schwellwert')), await t('#pgMsg'));
    await setVal('#pgThr', '60');
    await setVal('#pgIv', '5');
    await page.$eval('#pgMsg', e => e.textContent = '');
    await page.click('#pgSave');
    check('Ping: Prüfabstand < 10 s abgelehnt', await until(async () => (await t('#pgMsg')).includes('Prüfabstand')), await t('#pgMsg'));
    await setVal('#pgIv', '90');
    await page.$eval('#pgMsg', e => e.textContent = '');
    await page.click('#pgSave');
    check('Ping: Schwellwert < Prüfabstand abgelehnt', await until(async () => (await t('#pgMsg')).includes('mind. Prüfabstand')), await t('#pgMsg'));
    await setVal('#pgIv', '30');
    await page.click('#pgSave');
    check('Ping: Prüfabstand in Tabelle', await until(async () => ((await rows('#pgBody'))[0]?.[2] || '') === '60 s / alle 30 s'), JSON.stringify(await rows('#pgBody')));
    check('Ping: Formular nach Speichern zurück auf 10 s', (await page.$eval('#pgIv', e => e.value)) === '10');
    check('Ping: erreichbares Ziel ✓ mit ms', await until(async () => /✓ \d+ ms/.test((await rows('#pgBody'))[0]?.[3] || ''), 15000), JSON.stringify(await rows('#pgBody')));
    await page.$$eval('#pgBody tr', r => r[0].querySelectorAll('button')[0].click());
    check('Ping: Bearbeiten lädt Prüfabstand', (await page.$eval('#pgIv', e => e.value)) === '30');
    await page.click('#pgCancel');
    await setVal('#pgName', 'Testziel');
    await setVal('#pgHost', '192.0.2.1');   // TEST-NET-1, antwortet garantiert nie
    await setVal('#pgThr', '10');
    await page.click('#pgSave');
    check('Ping: unerreichbares Ziel -> ALARM nach Schwellwert', await until(async () => ((await rows('#pgBody'))[1]?.[3] || '').startsWith('ALARM'), 35000), JSON.stringify(await rows('#pgBody')));
    check('Ping: Meldung im Alarmkanal', await until(async () => /#test -> PING-ALARM Testziel \(192\.0\.2\.1\) seit 1\d s ohne Antwort/.test(await t('#smLog'))), (await t('#smLog')).slice(-200));
    for (const n of ['Z3', 'Z4', 'Z5']) { await setVal('#pgName', n); await setVal('#pgHost', '192.0.2.' + n[1]); await setVal('#pgThr', '600'); await page.$eval('#pgMsg', e => e.textContent = ''); await page.click('#pgSave'); await until(async () => (await t('#pgMsg')) === 'Ping-Ziel angelegt'); }
    await setVal('#pgName', 'Z6'); await setVal('#pgHost', '192.0.2.6');
    await page.click('#pgSave');
    check('Ping: max. 5 Ziele', (await t('#pgMsg')) === 'Maximal 5 Ping-Ziele', (await t('#pgMsg')) + ' | ' + JSON.stringify((await rows('#pgBody')).map(r => r[0])));
    await page.click('#pgCancel').catch(() => {});
    for (let k = 0; k < 3; k++) {   // Z3..Z5 wieder löschen
      const before = (await rows('#pgBody')).length;
      await page.$$eval('#pgBody tr', r => r[r.length - 1].querySelectorAll('button')[1].click());
      await until(async () => (await rows('#pgBody')).length === before - 1);
    }
    check('Ping: zurück auf 2 Ziele', (await rows('#pgBody')).length === 2);
    // Ping-Ziel „aktiv bis bestätigt“ (E39)
    await page.$$eval('#pgBody tr', r => r[0].querySelectorAll('button')[0].click());
    check('Ping-ACK: Haken anfangs aus', !(await page.$eval('#pgAck', e => e.checked)));
    await page.$eval('#pgAck', e => { e.checked = true; });
    await page.click('#pgSave');
    check('Ping-ACK: gespeichert + in Tabelle', await until(async () => ((await rows('#pgBody'))[0]?.[2] || '').endsWith('bis ACK') &&
      (await page.evaluate(async () => (await (await fetch('/api/sm')).json()).config.pings[0].ackRequired)) === true), JSON.stringify((await rows('#pgBody'))[0]));
    await page.$$eval('#pgBody tr', r => r[0].querySelectorAll('button')[0].click());
    check('Ping-ACK: Bearbeiten lädt Haken', await page.$eval('#pgAck', e => e.checked));
    await page.$eval('#pgAck', e => { e.checked = false; });
    await page.click('#pgSave');
    await until(async () => !((await rows('#pgBody'))[0]?.[2] || '').endsWith('bis ACK'));
    await page.screenshot({ path: out + '/11_ping.png', fullPage: true });

    // ---------- Entfernte Repeater überwachen (E42) ----------
    const nDev0 = (await page.evaluate(async () => (await (await fetch('/api/sm')).json()).config)).devices.length;
    const nRule0 = (await page.evaluate(async () => (await (await fetch('/api/sm')).json()).config)).rules.length;
    await page.select('#sdType', 'repeater');
    check('Repeater: Typ blendet LAN-Felder aus', await page.$eval('#sdHost', e => e.closest('.fld').hidden) && !(await page.$eval('#sdKey', e => e.closest('.fld').hidden)));
    check('Repeater: Abfrageabstand 3600, min 900', (await page.$eval('#sdInt', e => e.value + '/' + e.min + '/' + e.max)) === '3600/900/43200');
    check('Repeater: Auswahl aus Adverts', await until(async () => (await page.$$eval('#sdRpt option', o => o.map(x => x.textContent))).some(x => x.startsWith('Solar-Hof · A1B2C3D4'))));
    await page.select('#sdRpt', 'a1b2c3d4' + '11'.repeat(28));
    check('Repeater: Auswahl füllt Schlüssel + Name', (await page.$eval('#sdKey', e => e.value)) === 'a1b2c3d4' + '11'.repeat(28) && (await page.$eval('#sdName', e => e.value)) === 'Solar-Hof');
    await setVal('#sdRPass', 'gast');
    await page.click('#sdSave');
    const solarRow = async () => (await rows('#smDevBody')).find(r => r[0] === 'Solar-Hof') || [];
    check('Repeater: online mit Akku, Temperatur, Laufzeit, Rauschen', await until(async () => {
      const r = await solarRow(); return (r[1] || '') === 'Funk · A1B2C3D4' && (r[2] || '').startsWith('✓') && (r[2] || '').includes('(direkt 2 Hops, 1200 ms)') &&
        /Akku 3\.7V · Temperatur 31\.5°C · Laufzeit 26\.1h · Rauschen -115dBm/.test(r[3] || ''); }, 10000), JSON.stringify(await solarRow()));
    const cfgR = await page.evaluate(async () => (await (await fetch('/api/sm')).json()).config);
    const dR = cfgR.devices[cfgR.devices.length - 1];
    check('Repeater: gespeichert als Typ repeater, Passwort maskiert, ohne Host', dR.type === 'repeater' && dR.pass === '***' && dR.host === undefined && dR.intervalS === 3600, JSON.stringify(dR));
    // Regel: Akku < 3,8 V -> ALARM
    const ri = String(cfgR.devices.length - 1);
    await page.select('#srDev', ri);
    check('Repeater: Messwerte für Regel', await until(async () => (await page.$$eval('#srPath option', o => o.map(x => x.value))).includes('repeater.battery')));
    await page.select('#srPath', 'repeater.battery');
    await page.select('#srOp', '1');
    await setVal('#srThr', '3.8');
    await setVal('#srHyst', '0.1');
    await page.click('#srSave');
    check('Repeater: Akku-Regel -> Meldung', await until(async () => /ALARM Solar-Hof: Akku 3\.7V \(<3\.8V\)/.test(await t('#smLog')), 10000), (await t('#smLog')).slice(-200));
    // Nicht erreichbarer Repeater: Regel-Messwerte trotzdem wählbar
    await page.select('#sdType', 'repeater');
    await setVal('#sdName', 'Funkloch');
    await setVal('#sdKey', 'd4c3b2a1' + '33'.repeat(28));
    await setVal('#sdInt', '100');
    await page.click('#sdSave');
    check('Repeater: unerreichbar -> Fehler', await until(async () => { const r = (await rows('#smDevBody')).find(x => x[0] === 'Funkloch') || []; return (r[2] || '').startsWith('✗ keine Antwort auf Anmeldung'); }, 10000),
          JSON.stringify((await rows('#smDevBody')).find(x => x[0] === 'Funkloch')));
    const cfgF = await page.evaluate(async () => (await (await fetch('/api/sm')).json()).config);
    check('Repeater: Abstand auf min. 900 s angehoben', cfgF.devices[cfgF.devices.length - 1].intervalS === 900);
    await page.select('#srDev', String(cfgF.devices.length - 1));
    check('Repeater: feste Messwerte auch ohne Abfrage', await until(async () => JSON.stringify(await page.$$eval('#srPath option', o => o.map(x => x.value))) ===
          JSON.stringify(['repeater.battery', 'repeater.temperature', 'repeater.uptimeH', 'repeater.noiseFloor'])), JSON.stringify(await page.$$eval('#srPath option', o => o.map(x => x.value))));
    // Fehleingaben
    await page.select('#sdType', 'repeater');
    await setVal('#sdName', 'Doppelt');
    await setVal('#sdKey', 'a1b2c3d4' + '11'.repeat(28));
    await page.click('#sdSave');
    check('Repeater: derselbe Repeater zweimal abgelehnt', await until(async () => (await t('#sdMsg')).includes('zweimal')), await t('#sdMsg'));
    await setVal('#sdKey', 'xyz');
    await page.click('#sdSave');
    check('Repeater: Schlüssel ungültig abgelehnt', await until(async () => (await t('#sdMsg')).includes('64 Hex-Zeichen')), await t('#sdMsg'));
    // Bearbeiten lädt Repeater-Felder
    await page.click('#sdCancel').catch(() => {});
    await page.$$eval('#smDevBody tr', r => r.find(x => x.children[0].textContent === 'Solar-Hof').querySelectorAll('button')[1].click());
    check('Repeater: Bearbeiten lädt Typ, Schlüssel, Passwort ***', (await page.$eval('#sdType', e => e.value)) === 'repeater' &&
          (await page.$eval('#sdKey', e => e.value)) === 'a1b2c3d4' + '11'.repeat(28) && (await page.$eval('#sdRPass', e => e.value)) === '***' &&
          !(await page.$eval('#sdRPass', e => e.closest('.fld').hidden)));
    await page.click('#sdCancel');
    check('Repeater: Abbrechen -> zurück auf Sensormeter', (await page.$eval('#sdType', e => e.value)) === 'sensormeter' && !(await page.$eval('#sdHost', e => e.closest('.fld').hidden)));
    await page.screenshot({ path: out + '/11b_repeater.png', fullPage: true });
    // Aufräumen: beide Repeater (mit Regel) löschen
    for (const nm of ['Funkloch', 'Solar-Hof']) {
      await page.$$eval('#smDevBody tr', (r, nm) => r.find(x => x.children[0].textContent === nm).querySelectorAll('button')[2].click(), nm);
      await until(async () => !(await rows('#smDevBody')).some(x => x[0] === nm));
    }
    const cfgE = await page.evaluate(async () => (await (await fetch('/api/sm')).json()).config);
    check('Repeater: aufgeräumt', cfgE.devices.length === nDev0 && cfgE.rules.length === nRule0, cfgE.devices.length + '/' + cfgE.rules.length);
  }

  // ---------- Einstellungen ----------
  const fs = require('fs'), path = require('path');
  const dl = path.resolve(out, 'downloads');
  fs.mkdirSync(dl, { recursive: true });
  fs.readdirSync(dl).forEach(f => fs.unlinkSync(path.join(dl, f)));
  const cdp = await page.createCDPSession();
  await cdp.send('Page.setDownloadBehavior', { behavior: 'allow', downloadPath: dl });
  const waitFor = async (fn, ms = 8000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn()) return true; await sleep(150); } return false; };
  const text = sel => page.$eval(sel, e => e.textContent);

  await page.click('nav a[data-v=settings]');
  check('Einst.: Profil geladen', await waitFor(async () => (await text('#profMsg')).includes('Abweichung')), await text('#profMsg'));
  const rows = await page.$$eval('#profBody tr', r => r.length);
  check('Einst.: Profil-Tabelle ohne Regionen', rows === 19 && !(await text('#profBody')).includes('region'), rows + ' Zeilen');
  const crBefore = await page.$eval('#f_rc', e => e.value);
  check('Einst.: CR vorher 5 (Upstream-Default)', crBefore === '5', crBefore);
  check('Einst.: fem.txgain-Feld entfernt (in 1.18.0 ohne Wirkung)', !(await page.$('#fb_radio\\.fem\\.txgain')));
  check('Einst.: fem.rxgain auf V4.3 verfügbar', !(await page.$eval('#fb_radio\\.fem\\.rxgain', e => e.classList.contains('na'))));
  check('Einst.: Regionen leer', await waitFor(async () => (await text('#regOut')).trim() === '* F'), await text('#regOut'));
  check('Einst.: Warnung „Keine Region angelegt“', await waitFor(async () => !(await page.$eval('#regWarn', e => e.hidden))));
  await page.screenshot({ path: out + '/05_settings_before.png', fullPage: true });

  await page.click('#profApply');
  check('Einst.: Profil übernommen', await waitFor(async () => (await text('#profMsg')) === 'Alles wie empfohlen'), await text('#profMsg'));
  await waitFor(async () => (await page.$eval('#f_rc', e => e.value)) === '8');
  check('Einst.: CR jetzt 8', (await page.$eval('#f_rc', e => e.value)) === '8');
  check('Einst.: dutycycle 10', (await page.$eval('#f_dutycycle', e => e.value)) === '10.0', await page.$eval('#f_dutycycle', e => e.value));
  check('Einst.: Neustart-Banner sichtbar', await page.$eval('#rebootBanner', e => e.classList.contains('on')));
  // Profil legt keine Regionen an (E36), Warnung bleibt bis eigene Regionen da sind
  await sleep(500);
  check('Einst.: Profil legt keine Regionen an', (await text('#regOut')).trim() === '* F' && !(await page.$eval('#regWarn', e => e.hidden)), await text('#regOut'));
  for (const n of ['de-by', 'rhein-main']) {
    await page.select('#regAct', 'put');
    await page.$eval('#regName', (e, v) => { e.value = v; }, n);
    await page.click('#regRun');
    await waitFor(async () => (await text('#regOut')).includes(n + ' F'));
  }
  await page.click('#regSave');
  await waitFor(async () => (await text('#regMsg')).length > 1 && (await text('#regMsg')) !== '…');
  const reg = await text('#regOut');
  check('Einst.: Regionen von Hand angelegt', ['de-by F', 'rhein-main F'].every(r => reg.includes(r)), JSON.stringify(reg));
  check('Einst.: Warnung weg', await waitFor(async () => await page.$eval('#regWarn', e => e.hidden)));
  check('Einst.: Profil weiter „Alles wie empfohlen“ (Regionen zählen nicht)', await waitFor(async () => (await text('#profMsg')) === 'Alles wie empfohlen'), await text('#profMsg'));

  // Feld ändern -> nur dieser set-Befehl, danach 1 Abweichung im Profil
  await page.$eval('#f_txdelay', e => { e.value = '1.5'; e.dispatchEvent(new Event('input')); });
  check('Einst.: Änderung markiert', await page.$eval('#fb_txdelay', e => e.classList.contains('chg')));
  await page.click('#setSave');
  check('Einst.: gespeichert', await waitFor(async () => (await text('#setMsg')) === 'Gespeichert'), await text('#setMsg'));
  check('Einst.: nur ein set-Befehl', (await text('#setOut')).trim().split('\n').length === 1, await text('#setOut'));
  check('Einst.: Profil meldet Abweichung', await waitFor(async () => (await text('#profMsg')) === '1 Abweichung(en)'), await text('#profMsg'));
  // V4.2 (GC1109): radio.fem.rxgain -> "Error: unsupported" ist nicht zutreffend, keine zusätzliche Abweichung
  const mockBoard = rev => page.evaluate(r => fetch('/api/mock/board', { method: 'POST', body: new URLSearchParams({ rev: r }) }), rev);
  const femRow = () => page.$$eval('#profBody tr', rs => { const r = rs.find(x => x.cells[0].textContent.includes('fem.rxgain'));
    return r ? { na: r.classList.contains('na'), ist: r.cells[1].textContent, st: r.cells[3].textContent } : null; });
  await mockBoard('v42');
  await page.click('#profReload');
  check('Einst.: V4.2 – fem.rxgain nicht zutreffend', await waitFor(async () => { const r = await femRow(); return r && r.na && r.st === '–'; }), JSON.stringify(await femRow()));
  check('Einst.: V4.2 – weiter nur 1 Abweichung', (await text('#profMsg')) === '1 Abweichung(en)', await text('#profMsg'));
  await mockBoard('v43');
  await page.click('#profReload');
  check('Einst.: V4.3 – fem.rxgain wieder ✓', await waitFor(async () => { const r = await femRow(); return r && !r.na && r.st === '✓'; }), JSON.stringify(await femRow()));
  // Ungültiger Wert -> CLI lehnt ab, UI zeigt Fehler
  await page.$eval('#f_advert\\.interval', e => { e.value = '30'; e.dispatchEvent(new Event('input')); });
  await page.click('#setSave');
  check('Einst.: Fehler sichtbar', await waitFor(async () => (await text('#setMsg')).includes('abgelehnt')), await text('#setMsg'));
  check('Einst.: Wert nicht übernommen', await waitFor(async () => (await page.$eval('#f_advert\\.interval', e => e.value)) === '240'));

  // Backup mit Schlüssel
  await page.click('#bkKey');
  await page.click('#bkDown');
  check('Backup: Datei geschrieben', await waitFor(async () => fs.readdirSync(dl).some(f => f.endsWith('.json'))));
  const bkFile = path.join(dl, fs.readdirSync(dl).find(f => f.endsWith('.json')));
  const bk = JSON.parse(fs.readFileSync(bkFile, 'utf8'));
  check('Backup: Inhalt', bk.commands.includes('set tx 17') && bk.commands.includes('set radio 869.618,62.5,8,8') &&
        bk.commands.includes('region put rhein-main') && bk.commands.some(c => c.startsWith('set prv.key ')), bk.commands.length + ' Befehle');
  check('Backup: unsupported fem.txgain ausgelassen', !bk.commands.some(c => c.includes('fem.txgain')));
  check('Backup: Sensormeter-Konfig enthalten (per Kanalname, mit Passwort)', !!bk.sensormeter && bk.sensormeter.devices.length === 1 &&
        bk.sensormeter.rules[0].channel === 'sensormeter' && bk.sensormeter.settings.defaultChannel === '#test' && bk.sensormeter.devices[0].pass === 'geheim',
        JSON.stringify(bk.sensormeter && bk.sensormeter.devices));
  check('Backup (voll): Admin-, Gast-, WLAN-Passwort', bk.version === 2 && bk.secrets === true && bk.adminPassword === 'password' &&
        bk.commands.some(c => c.startsWith('set guest.password')) && bk.gw && bk.gw.wifi.ssid === 'TestNetz' && bk.gw.wifi.pass === 'geheim123' &&
        bk.gw.hostname === '', JSON.stringify(bk.gw));
  check('Backup: ACL als setperm', bk.commands.includes('setperm c0ffee' + '11'.repeat(29) + ' 3'), bk.commands.filter(c => c.startsWith('setperm')).join());
  // Backup ohne Haken: keine Geheimnisse
  fs.renameSync(path.join(dl, fs.readdirSync(dl).find(f => f.endsWith('.json'))), path.join(dl, 'voll.json.bak'));
  await page.click('#bkKey');
  await page.click('#bkDown');
  check('Backup (ohne Geheimnisse): Datei', await waitFor(async () => fs.readdirSync(dl).some(f => f.endsWith('.json'))));
  const bkLite = JSON.parse(fs.readFileSync(path.join(dl, fs.readdirSync(dl).find(f => f.endsWith('.json'))), 'utf8'));
  check('Backup (ohne Geheimnisse): nichts Geheimes', bkLite.secrets === false && !('adminPassword' in bkLite) && !('pass' in bkLite.gw.wifi) &&
        !bkLite.commands.some(c => c.startsWith('set prv.key') || c.startsWith('set guest.password')) && bkLite.sensormeter.devices[0].pass === '' &&
        bkLite.commands.some(c => c.startsWith('setperm ')) && bkLite.gw.wifi.ssid === 'TestNetz', JSON.stringify(bkLite.gw));
  fs.unlinkSync(path.join(dl, fs.readdirSync(dl).find(f => f.endsWith('.json'))));
  fs.renameSync(path.join(dl, 'voll.json.bak'), bkFile);
  check('Backup: Ping-Ziele enthalten', !!bk.sensormeter && Array.isArray(bk.sensormeter.pings) && bk.sensormeter.pings.length === 2 &&
        bk.sensormeter.pings[1].host === '192.0.2.1' && bk.sensormeter.pings[1].thresholdS === 10 &&
        bk.sensormeter.pings[0].intervalS === 30 && bk.sensormeter.pings[1].intervalS === 10, JSON.stringify(bk.sensormeter && bk.sensormeter.pings));
  check('Backup: Kanäle enthalten', Array.isArray(bk.channels) && bk.channels.length === 3 && bk.channels.some(c => c.name === 'sensormeter' && c.key === 'ABEiM0RVZneImaq7zN3u/w==' && c.scope === 'rhein-main'), JSON.stringify(bk.channels));

  // Zustand verstellen, dann Backup einspielen
  await runCli(page, 'set tx 5');
  await runCli(page, 'region remove de-by');
  const input = await page.$('#bkFile');
  await input.uploadFile(bkFile);
  await waitFor(async () => !(await page.$eval('#bkRestore', e => e.disabled)));
  check('Restore: Schlüssel in Vorschau maskiert', (await text('#bkOut')).includes('set prv.key ••••••••') && !(await text('#bkOut')).includes('abab'));
  check('Restore: Optionen Admin-Passwort + WLAN sichtbar', await page.$eval('#bkOpts', e => !e.hidden) &&
        await page.$eval('#bkAdmL', e => !e.hidden) && await page.$eval('#bkWifiL', e => !e.hidden) && !(await page.$eval('#bkWifi', e => e.checked || e.disabled)));
  check('Restore: Vorschau nennt ACL und WLAN', (await text('#bkOut')).includes('Zugriffsliste: 1 Einträge') && (await text('#bkOut')).includes('WLAN „TestNetz“ (mit Passwort)'), await text('#bkOut'));
  await page.click('#bkAdm');   // erster Durchlauf ohne Passwort/WLAN
  await page.click('#bkRestore');
  check('Restore: eingespielt', await waitFor(async () => (await text('#bkMsg')) === 'Eingespielt', 15000), await text('#bkMsg'));
  check('Restore: Auswahl danach zurückgesetzt', await page.$eval('#bkRestore', e => e.disabled) && (await page.$eval('#bkFile', e => e.value)) === '');
  check('Restore: tx wieder 17', await waitFor(async () => (await page.$eval('#f_tx', e => e.value)) === '17'));
  check('Restore: Region wieder da', await waitFor(async () => (await text('#regOut')).includes('de-by F')));
  // Zweiter Durchlauf: Admin-Passwort + WLAN aus dem Backup zurückholen
  await page.evaluate(() => fetch('/api/backup/apply', { method: 'POST', body: new URLSearchParams({ ssid: 'AnderesNetz', pass: 'x', hostname: 'anders' }) }));
  await runCli(page, 'password temp1');
  await page.$eval('#bkMsg', e => e.textContent = '');
  await input.uploadFile(bkFile);
  await waitFor(async () => (await text('#bkMsg')).includes('bereit'));
  check('Restore: WLAN-Option trotz anderer SSID wählbar (Passwort im Backup)', !(await page.$eval('#bkWifi', e => e.disabled)));
  await page.click('#bkWifi');
  await page.click('#bkRestore');
  check('Restore: Admin-Passwort + WLAN gemeldet', await waitFor(async () => (await text('#bkMsg')).includes('Admin-Passwort übernommen') && (await text('#bkMsg')).includes('WLAN übernommen'), 15000), await text('#bkMsg'));
  const ex2 = await page.evaluate(async () => (await fetch('/api/backup/extra?secrets=1')).json());
  check('Restore: WLAN/Hostname/Admin-Passwort wieder wie im Backup', await waitFor(async () => {
    const e = await page.evaluate(async () => (await fetch('/api/backup/extra?secrets=1')).json());
    return e.wifi.ssid === 'TestNetz' && e.wifi.pass === 'geheim123' && e.hostname === '' && e.adminPassword === 'password';
  }), JSON.stringify(ex2));
  // Backup ohne WLAN-Passwort und andere SSID -> Option gesperrt
  await page.evaluate(() => fetch('/api/backup/apply', { method: 'POST', body: new URLSearchParams({ ssid: 'AnderesNetz', pass: 'x' }) }));
  const lite = path.join(dl, 'lite.json');
  fs.writeFileSync(lite, JSON.stringify(Object.assign({}, bkLite, { commands: ['set tx 17'] })));
  await page.$eval('#bkMsg', e => e.textContent = '');
  await input.uploadFile(lite);
  await waitFor(async () => (await text('#bkMsg')).includes('bereit'));
  check('Restore: WLAN ohne Passwort bei anderer SSID gesperrt', await page.$eval('#bkWifi', e => e.disabled) && await page.$eval('#bkAdmL', e => e.hidden));
  await page.evaluate(() => fetch('/api/backup/apply', { method: 'POST', body: new URLSearchParams({ ssid: 'TestNetz', pass: 'geheim123' }) }));
  const apiErr = await page.evaluate(async () => { const r = await fetch('/api/backup/apply', { method: 'POST', body: new URLSearchParams({ ssid: 'Fremd' }) }); return r.status + ' ' + (await r.json()).error; });
  check('Restore-API: fremde SSID ohne Passwort abgelehnt', apiErr === '400 WLAN-Passwort fehlt im Backup', apiErr);

  // Passwort ändern -> in Konsole maskiert
  await page.type('#admPass', 'geheim123');
  await page.click('#admSave');
  check('Passwort: Antwort maskiert', await waitFor(async () => (await text('#admMsg')).includes('********')), await text('#admMsg'));
  await page.screenshot({ path: out + '/06_settings_after.png', fullPage: true });
  await page.click('nav a[data-v=console]');
  await sleep(1500);
  const conTxt = await page.$eval('#conOut', e => e.innerText);
  check('Passwort: nicht im Konsolen-Log', !conTxt.includes('geheim123') && conTxt.includes('password ********'));
  check('Restore: Schlüssel nicht im Konsolen-Log', !conTxt.includes('abababab'));

  await page.setViewport({ width: 390, height: 844 });
  await page.click('nav a[data-v=console]');
  await sleep(500);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check('Mobil: kein horizontales Scrollen', !overflow);
  await page.screenshot({ path: out + '/04_mobile.png' });
  await page.click('nav a[data-v=settings]');
  await sleep(800);
  const overflow2 = await page.evaluate(() => document.documentElement.scrollWidth > window.innerWidth);
  check('Mobil: Einstellungen ohne horizontales Scrollen', !overflow2);
  await page.screenshot({ path: out + '/07_settings_mobile.png', fullPage: true });

  // ---------- Firmware-Update (System) ----------
  {
    await page.setViewport({ width: 1200, height: 900 });
    const t = async sel => page.$eval(sel, e => e.textContent);
    const until = async (fn, ms = 8000) => { const s = Date.now(); while (Date.now() - s < ms) { if (await fn()) return true; await sleep(150); } return false; };
    const root = path.resolve(__dirname, '..', '..');
    const binV4 = path.join(root, '.pio/build/gateway_heltec_v4/firmware.bin');
    const binR8 = path.join(root, '.pio/build/gateway_heltec_v4_r8/firmware.bin');
    for (const b of [binV4, binR8]) {
      if (!fs.existsSync(b)) throw new Error('Vorbedingung fehlt: ' + b + ' (beide Envs bauen: tools\\host-test.ps1 -Build)');
    }
    const txt = path.join(dl, 'keine-firmware.txt');
    fs.writeFileSync(txt, 'Hallo, ich bin keine Firmware');
    const old = path.join(dl, 'alt.bin');
    fs.writeFileSync(old, Buffer.concat([Buffer.alloc(5000), Buffer.from('MCGW-FW-ID:MESHCORE-GW-HELTEC-V4:0.0.1:MCGW-FW-END'), Buffer.alloc(5000)]));

    // ---------- Hostname folgt Gerätename (E32) ----------
    await page.click('nav a[data-v=wifi]');
    const st = async () => (await page.evaluate(async () => (await fetch('/api/status')).json())).wifi;
    const devName = (await page.evaluate(async () => (await fetch('/api/status')).json())).node.name;
    const expHost = devName.toLowerCase().replace(/[ _]+/g, '-').replace(/[^a-z0-9-]/g, '');
    check('Hostname: automatisch = Gerätename', await until(async () => {
      const w = await st(); return w.hostname_auto === true && w.hostname === expHost; }), JSON.stringify(await st()) + ' / ' + devName);
    check('Hostname: Haken gesetzt, Feld gesperrt mit wirksamem Namen', await until(async () => page.evaluate(n =>
      hostAuto.checked && hostname.disabled && hostname.value === n, expHost)), await page.$eval('#hostname', e => e.value));
    check('Hostname: Status zeigt „(wie Gerätename)“', await until(async () => (await t('#w_host')) === expHost + ' (wie Gerätename)'), await t('#w_host'));
    await runCli(page, 'set name Werk Statt_GW2');
    check('Hostname: folgt neuem Gerätenamen', await until(async () => (await st()).hostname === 'werk-statt-gw2'), (await st()).hostname);
    await runCli(page, 'set name ' + devName);
    await page.$eval('#ssid', e => e.value = 'TestNetz');
    await page.click('#hostAuto');
    check('Hostname: Haken weg -> Feld frei', !(await page.$eval('#hostname', e => e.disabled)));
    await page.$eval('#hostname', e => e.value = '');
    await page.type('#hostname', 'Eigener Name');
    await page.$eval('#wifiForm', f => f.requestSubmit());
    check('Hostname: eigener Name gespeichert (bereinigt)', await until(async () => {
      const w = await st(); return w.hostname === 'eigener-name' && w.hostname_auto === false; }), JSON.stringify(await st()));
    await page.click('#hostAuto');
    await page.$eval('#wifiForm', f => f.requestSubmit());
    check('Hostname: Haken wieder an -> automatisch', await until(async () => (await st()).hostname_auto === true), JSON.stringify(await st()));
    await page.evaluate(() => fetch('/api/wifi', { method: 'POST', body: new URLSearchParams({ ssid: 'TestNetz', hostname: 'meshcore-gw' }) }));
    check('Hostname: alter Werkswert meshcore-gw = automatisch', await until(async () => (await st()).hostname_auto === true), JSON.stringify(await st()));

    // ---------- Feste IP (E40) ----------
    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('nav a[data-v=wifi]');
    await until(async () => (await t('#w_ipmode')) === 'DHCP');
    check('IP: Status „Adressvergabe DHCP“', (await t('#w_ipmode')) === 'DHCP', await t('#w_ipmode'));
    check('IP: Felder anfangs versteckt', await page.$eval('#ipBox', e => e.hidden));
    await page.$eval('#ssid', e => e.value = 'TestNetz');
    await page.click('#ipStatic');
    check('IP: Haken -> Felder mit aktuellen DHCP-Werten', !(await page.$eval('#ipBox', e => e.hidden)) &&
      (await page.evaluate(() => [ipAddr.value, ipMask.value, ipGw.value, ipDns1.value].join(' '))) === '192.168.1.50 255.255.255.0 192.168.1.1 ',
      await page.evaluate(() => [ipAddr.value, ipMask.value, ipGw.value, ipDns1.value].join(' ')));
    const setIp = (a, gw) => page.evaluate((a, gw) => { ipAddr.value = a; if (gw) ipGw.value = gw; ipAddr.dispatchEvent(new Event('input')); }, a, gw);
    await setIp('192.168.1.99');
    await page.click('#ipCheckBtn');
    check('IP: Prüfen -> belegt mit MAC', await until(async () => (await t('#wifiMsg')).includes('BELEGT')) && (await t('#wifiMsg')).includes('MAC'), await t('#wifiMsg'));
    await setIp('192.168.1.50');
    await page.click('#ipCheckBtn');
    check('IP: Prüfen -> eigene Adresse', await until(async () => (await t('#wifiMsg')).includes('aktuelle Adresse des Gateways')), await t('#wifiMsg'));
    await setIp('192.168.1.99');
    await page.$eval('#wifiForm', f => f.requestSubmit());
    check('IP: Speichern mit belegter Adresse abgelehnt', await until(async () => (await t('#wifiMsg')).includes('ist belegt')), await t('#wifiMsg'));
    check('IP: belegte Adresse NICHT gespeichert', (await st()).cfg.ip === '', JSON.stringify((await st()).cfg));
    await setIp('192.168.1.77', '10.0.0.1');
    await page.$eval('#wifiForm', f => f.requestSubmit());
    check('IP: Router außerhalb des Subnetzes abgelehnt', await until(async () => (await t('#wifiMsg')).includes('nicht im Subnetz')), await t('#wifiMsg'));
    await setIp('192.168.1.77', '192.168.1.1');
    await page.evaluate(() => { ipAddr.value = 'abc'; });
    await page.$eval('#wifiForm', f => f.requestSubmit());
    check('IP: ungültige Adresse im Browser abgefangen', (await t('#wifiMsg')) === 'IP-Adresse ungültig', await t('#wifiMsg'));
    await setIp('192.168.1.77');
    await page.$eval('#wifiForm', f => f.requestSubmit());
    check('IP: freie Adresse gespeichert, Hinweis auf neue URL', await until(async () => (await t('#wifiMsg')).includes('http://192.168.1.77/')), await t('#wifiMsg'));
    check('IP: Einstellung + Prüfung vorgemerkt', await until(async () => { const c = (await st()).cfg; return c.ip === '192.168.1.77' && c.gw === '192.168.1.1' && c.pending === true; }), JSON.stringify((await st()).cfg));
    check('IP: Status zeigt „wird geprüft“', await until(async () => (await t('#w_ipmode')) === 'DHCP (feste IP 192.168.1.77 wird geprüft)'), await t('#w_ipmode'));
    const bkIp = await page.evaluate(async () => (await (await fetch('/api/backup/extra')).json()).wifi);
    check('IP: im Backup enthalten', bkIp.ip === '192.168.1.77' && bkIp.mask === '255.255.255.0' && bkIp.gw === '192.168.1.1', JSON.stringify(bkIp));
    await setIp('10.1.1.5', '10.1.1.1');
    await page.$eval('#wifiForm', f => f.requestSubmit());
    check('IP: anderes Subnetz -> Rückfrage, dann gespeichert', await until(async () => (await st()).cfg.ip === '10.1.1.5'), JSON.stringify((await st()).cfg));
    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('nav a[data-v=wifi]');
    check('IP: nach Neuladen Haken + Werte aus der Einstellung', await until(async () => page.evaluate(() => ipStatic.checked && !ipBox.hidden && ipAddr.value === '10.1.1.5')));
    await page.$eval('#ssid', e => e.value = 'TestNetz');
    await page.click('#ipStatic');
    await page.$eval('#wifiForm', f => f.requestSubmit());
    check('IP: Haken weg -> wieder DHCP', await until(async () => { const c = (await st()).cfg; return c.ip === '' && c.pending === false; }), JSON.stringify((await st()).cfg));
    await page.screenshot({ path: out + '/12_ip.png', fullPage: true });

    // ---------- Akku verbaut (E48) ----------
    const st0 = async () => page.evaluate(async () => (await fetch('/api/status')).json());
    check('Akku-Einstellung: anfangs automatisch', await until(async () => (await page.$eval('#batMode', e => e.value)) === 'auto'));
    await page.select('#batMode', 'no');
    await page.click('#batSave');
    check('Akku-Einstellung: "nein" übernommen', await until(async () => (await t('#batMsg')) === 'Übernommen' &&
          (await st0()).gateway.battery.mode === 'no'), await t('#batMsg'));
    await page.select('#batMode', 'auto');
    await page.click('#batSave');
    check('Akku-Einstellung: zurück auf automatisch', await until(async () => (await st0()).gateway.battery.mode === 'auto'));
    await page.evaluate(() => fetch('/mock/battery?state=absent'));

    // ---------- Kanal-API (E43) ----------
    const api =(path, hdr) => page.evaluate(async (p, h) => { const r = await fetch(p, { headers: h || {} }); return { code: r.status, j: await r.json() }; }, path, hdr);
    check('API: anfangs aus', await until(async () => (await t('#ak_state')).startsWith('aus')) && await page.$eval('#akOff', e => e.hidden));
    check('API: aus -> 403', (await api('/api/v1/channels', { 'X-API-Key': 'x' })).code === 403);
    await page.click('#akNew');
    check('API: Schlüssel erzeugt und sichtbar', await until(async () => (await t('#ak_state')) === 'eingeschaltet' && /^[0-9a-f]{32}$/.test(await t('#ak_key'))), await t('#ak_key'));
    const key1 = await t('#ak_key');
    await page.click('#akShow');
    check('API: Verbergen maskiert', /^[0-9a-f]{4}•+[0-9a-f]{4}$/.test(await t('#ak_key')), await t('#ak_key'));
    await page.click('#akShow');
    check('API: ohne Schlüssel -> 401', (await api('/api/v1/channels')).code === 401);
    check('API: falscher Schlüssel -> 401', (await api('/api/v1/channels', { 'X-API-Key': key1.replace(/.$/, c => c === '0' ? '1' : '0') })).code === 401);
    const ch = await api('/api/v1/channels', { 'X-API-Key': key1 });
    check('API: Kanäle mit Schlüssel', ch.code === 200 && ch.j.channels.some(c => c.name === '#test' && c.kind === 'hashtag') && /^[0-9a-f]{8}$/.test(ch.j.boot) &&
          ch.j.channels.every(c => !('secret' in c) && !('key' in c)), JSON.stringify(ch.j).slice(0, 200));
    check('API: Bearer geht auch', (await api('/api/v1/channels', { Authorization: 'Bearer ' + key1 })).code === 200);
    const m1 = await api('/api/v1/messages?since=0', { 'X-API-Key': key1 });
    check('API: Nachrichten mit Absender/Text/Richtung', m1.code === 200 && m1.j.messages.some(m => m.dir === 'rx' && m.sender && m.text && m.channel && typeof m.hops === 'number') &&
          m1.j.messages.some(m => m.dir === 'tx'), JSON.stringify(m1.j.messages.slice(-2)));
    check('API: Seq aufsteigend, next dahinter', m1.j.messages.every((m, i, a) => !i || m.seq > a[i - 1].seq) && m1.j.next > m1.j.messages[m1.j.messages.length - 1].seq);
    let cur = m1.j.next, all = m1.j.messages.length;
    for (let k = 0; k < 20; k++) { const r = await api('/api/v1/messages?since=' + cur, { 'X-API-Key': key1 }); if (r.j.next === cur) break; all += r.j.messages.length; cur = r.j.next; }
    const m2 = await api('/api/v1/messages?since=' + cur, { 'X-API-Key': key1 });
    check('API: mit next keine alten Nachrichten doppelt', m2.j.messages.every(m => m.seq >= cur), cur + ' ' + JSON.stringify(m2.j.messages.map(m => m.seq)));
    const mf = await api('/api/v1/messages?since=0&channel=' + encodeURIComponent('#test'), { 'X-API-Key': key1 });
    check('API: Filter nach Kanal', mf.j.messages.length > 0 && mf.j.messages.every(m => m.channel === '#test'), mf.j.messages.length + '');
    // Senden über die API (E44)
    const apiSend = (ch, text, k) => page.evaluate(async (c, x, kk) => { const r = await fetch('/api/v1/send', { method: 'POST', headers: { 'X-API-Key': kk },
      body: new URLSearchParams({ channel: c, text: x }) }); return { code: r.status, j: await r.json() }; }, ch, text, k);
    check('API-Senden: ohne Freigabe -> 403', (await apiSend('#test', 'x', key1)).code === 403);
    check('API-Senden: Kanalauswahl sichtbar', !(await page.$eval('#akSendRow', e => e.hidden)) &&
          (await page.$$eval('#akSendCh option', o => o.map(x => x.value))).includes('#test'));
    await page.select('#akSendCh', '#test');
    await page.click('#akSendSave');
    check('API-Senden: freigegeben', await until(async () => (await t('#akMsg')) === 'Senden erlaubt in #test'), await t('#akMsg'));
    check('API-Senden: anderer Kanal -> 403', (await apiSend('sensormeter', 'x', key1)).code === 403);
    check('API-Senden: falscher Schlüssel -> 401', (await apiSend('#test', 'x', '0'.repeat(32))).code === 401);
    const s1 = await apiSend('#test', '⚠ Wetterwarnung: Amtliche WARNUNG vor STURMBÖEN', key1);
    check('API-Senden: gesendet', s1.code === 200 && s1.j.ok && !s1.j.truncated && s1.j.text === '⚠ Wetterwarnung: Amtliche WARNUNG vor STURMBÖEN', JSON.stringify(s1.j));
    let txAll = [], cur2 = 0;
    for (let k = 0; k < 20; k++) { const r = await api('/api/v1/messages?since=' + cur2 + '&channel=%23test', { 'X-API-Key': key1 }); txAll = txAll.concat(r.j.messages); if (r.j.next === cur2) break; cur2 = r.j.next; }
    check('API-Senden: als tx im Kanal', txAll.some(m => m.dir === 'tx' && m.text === s1.j.text), JSON.stringify(txAll.slice(-1)));
    const s2 = await apiSend('#test', 'Ä'.repeat(100), key1);
    check('API-Senden: zu lang -> UTF-8-sicher gekürzt', s2.code === 200 && s2.j.truncated && /^Ä+$/.test(s2.j.text) &&
          new TextEncoder().encode(s2.j.text).length <= 158 - new TextEncoder().encode((await page.evaluate(async () => (await (await fetch('/api/status')).json()).node.name))).length, s2.j.text.length);
    check('API-Senden: leer -> 400', (await apiSend('#test', '   ', key1)).code === 400);
    let lim = 0;
    for (let k = 0; k < 10; k++) { const r = await apiSend('#test', 'Test ' + k, key1); if (r.code === 429) { lim = k; break; } }
    check('API-Senden: 10 pro Stunde, dann 429', lim === 8, lim);
    const lgs = await page.evaluate(async () => (await fetch('/api/log/download')).text());
    check('API-Senden: im Ereignis-Log', /API   Senden in #test von 127\.0\.0\.1/.test(lgs) && lgs.includes('(gekürzt)'));
    await page.select('#akSendCh', '');
    await page.click('#akSendSave');
    check('API-Senden: wieder nur lesen', await until(async () => (await t('#akMsg')) === 'Senden nicht erlaubt') && (await apiSend('#test', 'x', key1)).code === 403);
    await page.click('#akNew');   // Rückfrage wird angenommen
    check('API: neu erzeugt -> alter Schlüssel ungültig', await until(async () => (await t('#ak_key')) !== key1 && /^[0-9a-f]{32}$/.test(await t('#ak_key'))) &&
          (await api('/api/v1/channels', { 'X-API-Key': key1 })).code === 401 && (await api('/api/v1/channels', { 'X-API-Key': await t('#ak_key') })).code === 200);
    const lgk = await page.evaluate(async () => (await fetch('/api/log/download')).text());
    check('API: Schlüssel nicht im Ereignis-Log', !lgk.includes(key1) && lgk.includes('Kanal-API: neuer Schlüssel erzeugt'));
    await page.screenshot({ path: out + '/12b_api.png' });
    await page.click('#akOff');
    check('API: ausgeschaltet -> 403', await until(async () => (await t('#ak_state')).startsWith('aus')) && (await api('/api/v1/messages', { 'X-API-Key': key1 })).code === 403);
    await page.reload({ waitUntil: 'networkidle0' });

    await page.click('nav a[data-v=wifi]');
    check('OTA: Board angezeigt', await until(async () => (await t('#fw_proj')) === 'MESHCORE-GW-HELTEC-V4'), await t('#fw_proj'));
    const upload = async (file, force) => {
      await page.$eval('#otaForce', (e, f) => { e.checked = f; }, force);
      const inp = await page.$('#otaFile');
      await inp.uploadFile(file);
      await page.$eval('#otaFile', e => e.dispatchEvent(new Event('change')));
      await page.click('#otaBtn');
      await until(async () => /Abgelehnt|Installiert/.test(await t('#otaMsg')), 20000);
      return t('#otaMsg');
    };
    let m = await upload(txt, false);
    check('OTA: Textdatei abgelehnt', m.includes('kein Gateway-Firmware-Merkmal'), m);
    m = await upload(binR8, false);
    check('OTA: R8-Firmware auf V4 abgelehnt', m.includes('falsche Firmware: MESHCORE-GW-HELTEC-V4-R8'), m);
    m = await upload(old, false);
    check('OTA: Downgrade abgelehnt', m.includes('Downgrade') && m.includes('0.0.1'), m);
    m = await upload(old, true);
    check('OTA: Downgrade mit Erzwingen', m.includes('Installiert (0.0.1)'), m);
    await page.reload({ waitUntil: 'networkidle0' });   // Reload-Timer der Seite verwerfen
    await page.click('nav a[data-v=wifi]');
    m = await upload(binV4, false);
    check('OTA: echte V4-Firmware (gleiche Version) angenommen', /Installiert \(\d+\.\d+\.\d+\)/.test(m), m);
    await page.screenshot({ path: out + '/09_system_ota.png', fullPage: true });

    // ---------- Ereignis-Log (E27) ----------
    await page.reload({ waitUntil: 'networkidle0' });
    await page.click('nav a[data-v=wifi]');
    check('Log: Größe angezeigt', await until(async () => / KB von 128 KB$/.test(await t('#lg_size'))), await t('#lg_size'));
    check('Log: Download-Link', (await page.$eval('#lgDown', e => e.getAttribute('href'))) === '/api/log/download');
    const lg = await page.evaluate(async () => { const r = await fetch('/api/log/download'); return { cd: r.headers.get('Content-Disposition'), body: await r.text() }; });
    const hn = (await page.evaluate(async () => (await fetch('/api/status')).json())).wifi.hostname;
    check('Log: als Datei mit Hostname', lg.cd === 'attachment; filename="meshcore-gw-log-' + hn + '.txt"', lg.cd);
    check('Log: enthält Befehle, Ping-Alarm, Systemmeldung', /^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d CMD   set tx 5$/m.test(lg.body) &&
          /MELD  #test -> PING-ALARM Testziel/.test(lg.body) && / SYS   Gateway gestartet/.test(lg.body), lg.body.slice(0, 300));
    check('Log: Passwörter/Schlüssel nie im Klartext', !lg.body.includes('temp1') && !lg.body.includes('geheim123') && !/abababab/.test(lg.body) &&
          lg.body.includes('CMD   password ********') && lg.body.includes('CMD   set prv.key ********') && lg.body.includes('CMD   set guest.password ********'),
          lg.body.split('\n').filter(l => /password|prv\.key/.test(l)).join(' / '));
    await page.click('#lgClear');
    check('Log: gelöscht', await until(async () => (await t('#lgMsg')) === 'Gelöscht'));
    const lg2 = await page.evaluate(async () => (await fetch('/api/log/download')).text());
    check('Log: nach Löschen nur Löschvermerk', lg2.trim().split('\n').length === 1 && lg2.includes('LOG   Log gelöscht'), lg2);
    await page.screenshot({ path: out + '/12_system_log.png', fullPage: true });
  }

  check('Keine JS-Fehler', errors.length === 0, errors.join(' | '));
  await browser.close();
  console.log(fails ? `${fails} FEHLER` : 'ALLE TESTS OK');
  process.exit(fails ? 1 : 0);
})();
