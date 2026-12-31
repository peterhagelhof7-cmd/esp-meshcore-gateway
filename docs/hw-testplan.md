# Hardware-Testplan (wenn das Heltec V4 da ist)

Stand 0.7.1 (2026-10-14). Erster HW-Test am Standard-V4 (COM4, 10.10.0.151) begonnen: [x] = am Gerät
bestätigt, [-] = entfallen. Befunde und Fixes: `docs/entscheidungen.md` E29.

## 0. Vorbereitung (nur lesen, nichts schreiben)
- [x] Platine per USB-C anschließen, COM-Port notieren
- [x] Variante auslesen: `esptool --port COMx flash_id` + Boot-Log → **2 MB PSRAM = V4**, **8 MB = V4-R8**
      → passendes Env wählen (`gateway_heltec_v4` bzw. `gateway_heltec_v4_r8`)
- [-] Falls schon Firmware drauf ist: **Flash-Abbild sichern** (`esptool read_flash 0 0x1000000 backup.bin`) — entfallen 2026-10-14: nur Werks-FW drauf, `read_flash` über USB-JTAG brach ab, User-OK ohne Backup
- [ ] Antenne anschließen, **bevor** gesendet wird (V4 mit PA)

## 1. Erstes Flashen (nur nach OK)
- [x] `pio run -e <env> -t upload` (volles USB-Flash, Partitionstabelle default_16MB)
- [x] Seriell 115200: `MeshCore Gateway 0.5.0 … CPU 240 MHz`, `[OTA] MCGW-FW-ID:…`
- [x] Erststart: Konsole zeigt „Erststart: wende Profil an“ + 23 Profil-Befehle mit OK
- [ ] OLED: Startbild, dann „Einrichtung: WLAN installer / installer http://192.168.4.1“

## 2. WLAN / Installer (M1)
- [ ] Mit AP `installer` verbinden → http://192.168.4.1 → Login `admin` / `password`
- [x] Netze suchen, Heim-WLAN speichern → Neustart → Station, IP im OLED und auf der Statusseite
- [ ] Falsches Passwort testen → nach 30 s zurück im Installer-AP
- [ ] Router aus/an → Reconnect ohne Neustart

## 3. Konsole + Pakete (M2)
- [x] `ver`, `board`, `get radio` → **869.618,62.5,8,8**
- [x] `stats-radio` → **Rauschpegel um −110 dBm** (sonst prüfen: rxgain/fem.rxgain aus?)
- [x] Paket-Log zeigt Adverts aus der Umgebung

## 4. Einstellungen (M3)
- [x] Empfehlungs-Tabelle: „Alles wie empfohlen“
- [ ] Name setzen (Standort + Kontakt), Admin-Passwort ändern → Neu-Login klappt
- [ ] Backup herunterladen (mit Schlüssel) und sicher ablegen
- [x] Uhrzeit: Konsole `clock` = aktuelle UTC-Zeit (NTP)
- [ ] **ERP prüfen:** Antenne + Kabel → tx 17 noch ≤ 27 dBm ERP? Sonst `set tx 16`

## 5. Kanäle (M4) – mit offizieller App auf dem Handy
- [ ] Im Gateway `#test` anlegen, in der App ebenfalls `#test`
- [ ] App → `#test` schreiben → erscheint im Gateway (Kanäle-Tab) mit SNR/Hops
- [ ] Gateway → `#test` schreiben → erscheint in der App als „<Gateway-Name>: …“
- [ ] Privater Kanal: Schlüssel aus dem Gateway (Base64) in der App importieren → beidseitig lesbar

## 6. OTA + Rollback (M5)
- [x] System-Tab: gleiche `firmware.bin` hochladen → Neustart → Partition wechselt, Status „Prüflauf“,
      nach 60 s „gültig“
- [x] Andere Board-Datei (R8 auf V4) → abgelehnt; Textdatei → abgelehnt
- [x] Rollback-Test (optional): Testbuild, der nach 10 s absichtlich abstürzt → Gerät kommt mit alter Version zurück
- [ ] OLED-Taste: kurz und lang → nur Seitenwechsel, **kein** Abschalten
- [ ] OLED Seite 4/4 „Nachricht“: Nachricht in `#test` aus der App → Kanal, Uhrzeit, Text mit Umlauten; Alarm-Test → „gesendet“
- [ ] Hostname automatisch: nach OTA 0.7.4 heißt das Gateway im WLAN `de-xx-ort02-gw` (Fritzbox, Status-Tab); `set name` ändern → Hostname zieht ohne Neustart nach (Ereignis-Log)
- [x] Nachbarn: nach OTA 0.7.5 steht nach ~2,5 min A1B2C3D4 im Status-Tab (Ereignis-Log „Nachbarsuche nach dem Start gesendet“); „Jetzt suchen“ → Countdown, Liste aktualisiert (2026-10-14: Suche 87 s nach Start, A1B2C3D4 +11,25 dB in der Tabelle; „Jetzt suchen“ nur am PC getestet)

## 7. Sensormeter (M6)
- [ ] Privaten Kanal „sensormeter“ anlegen (Scope rhein-main ist vorbelegt), als Standardkanal setzen
- [x] Gerät 10.10.0.148 eintragen → Status ✓, Temperatur und Feuchte sichtbar (2026-10-14: ERSTER-SM .148 + ERSTER-PoE .108, je 60 s, Takt am Gerät bestätigt)
- [ ] Regel Temperatur > (aktueller Wert − 1) → ALARM kommt in der App an
- [ ] Grenzwert hochsetzen → Entwarnung (Hysterese beachten)
- [ ] Sensormeter vom Strom → nach 3 Intervallen OFFLINE-Meldung, danach ONLINE
- [ ] Gateway-WLAN trennen → **keine** OFFLINE-Flut
- [ ] Mehr als 6 Meldungen/h provozieren → Rest „unterdrückt“ im Meldungs-Log

## 8. Ping-Check (M7)
- [ ] Router/NAS als Ping-Ziel (Schwelle 60 s, Prüfabstand 30 s) → Status ✓ mit ms, Tabelle „60 s / alle 30 s“
- [ ] Ziel `192.0.2.1`, Schwelle 30 s → nach ca. 30–40 s PING-ALARM im Alarmkanal (App)
- [ ] Ziel per Hostname (DNS) → IP wird angezeigt
- [ ] Gerät kurz vom Netz (unter Schwelle) → keine Meldung; länger → Alarm, danach PING-OK

## 8a. Backup/Restore + Ereignis-Log (M8)
- [ ] Backup **mit** Haken → Datei enthält prv.key, adminPassword, gw.wifi.pass, guest.password; **ohne** Haken nichts davon
- [ ] Mit der App einen Admin-Client anmelden → `get acl` in der Webkonsole zeigt ihn, Backup enthält `setperm …`
- [ ] Backup auf **zweitem/gelöschtem** Gerät (nach `erase`) einspielen inkl. Admin-Passwort + WLAN → gleiche Identität (Public Key), gleiche Einstellungen, Kanäle, Überwachung, Login mit altem Passwort
- [x] Ereignis-Log: Neustart über Web → nach dem Start enthält das Log „=== Start (Software-Neustart)“ und die Zeilen davor (Shutdown-Flush)
- [ ] Strom ziehen → nach Start „=== Start (Einschalten)“; Verlust höchstens der letzten 15 min
- [ ] Log läuft über 64 KB (z. B. viele `ver` in der Webkonsole) → `/gwlog.1.txt` entsteht, Gesamtgröße bleibt ≤ 128 KB
- [ ] WLAN-Router aus/an → NET-Zeilen „WLAN-Verbindung verloren“ / „WLAN verbunden“

## 9. Dauerlauf
- [ ] 24 h laufen lassen: freier Heap stabil (Status-Tab), keine Neustarts (Laufzeit), WLAN stabil

## Web-Flasher (E35)

- [x] https://peterhagelhof7-cmd.github.io/esp-meshcore-gateway/ in Chrome: „Verbinden & prüfen“ am Standard-V4 → „Erkannt: Heltec WiFi LoRa 32 V4 (ESP32-S3R2, 2 MB PSRAM)“, Ausstattung zeigt „Embedded PSRAM 2MB“ (nur prüfen reicht, danach „Neu prüfen“/Tab schließen; das Gateway startet dabei neu) (2026-10-14 User: erkannt V4 2 MB; Gateway danach normal neu gestartet, 0.7.5 gültig)
- [ ] Optional: Installieren ohne Löschen → 0.7.5 bleibt mit allen Einstellungen

## 10. Aktiv bis bestätigt (E39, 0.9.0)
- [ ] Regel mit Haken „aktiv bis bestätigt“, die sofort auslöst (z. B. Chiptemperatur > 30 °C, Kanal haus-alarm) → App zeigt `[ACK n] ALARM …`
- [ ] Nach 5 min `[ACK n] WDH 1/3: …` in der App, Überwachung → Offene Bestätigungen „1 von 3“
- [ ] In der App im Kanal `ACK n` antworten → Gateway antwortet `ACK n bestätigt (App-Name)`, keine weitere Wiederholung
- [ ] Antwort über „Antworten“ in der App (`@[Gateway-Name] ack`) bestätigt ebenfalls
- [ ] Neuer Alarm, Bestätigen über die Weboberfläche → `ACK n bestätigt (Web)` kommt in der App an
- [ ] Ping-Ziel mit Haken auf nicht erreichbare Adresse → `[ACK n] PING-ALARM …`, Wiederholung, ACK
- [ ] Testregel danach wieder löschen

## 11. Feste IP (E40, 0.9.0)
- [x] System → WLAN: Haken „feste IP“ → Felder mit aktuellen Werten (IP, 255.255.255.0, Router wie per DHCP, hier 10.10.0.254)
- [x] „Adresse prüfen“ mit IP eines vorhandenen Geräts (z. B. Sensormeter .148) → „BELEGT“ mit MAC; Speichern abgelehnt
- [x] „Adresse prüfen“ mit Windows-PC-IP (Ping meist geblockt) → trotzdem „BELEGT“ (ARP)
- [x] Freie Adresse speichern → Neustart, Ereignis-Log: „prüfe, ob die Adresse frei ist“ → „Feste IP … aktiv, Router … erreichbar“; Weboberfläche unter neuer IP, Status „Adressvergabe: fest“
- [ ] Danach Neustart ohne Prüfung (feste IP sofort), NTP/Sensormeter-Abfrage/Ping-Check laufen
- [ ] Falschen Router eintragen (z. B. .253, im Subnetz, nicht vorhanden) → nach Neustart zurück auf DHCP, Grund im WLAN-Tab und Log
- [ ] Haken weg → wieder DHCP

## 12. Zabbix-Anbindung (E41, 0.9.0) – braucht zweites Gerät + Zabbix
- [ ] Template `docs/zabbix-template-meshcore.yaml` importieren (Fehler beim Import notieren), Host `<gateway-hostname>` mit „MeshCore Gateway Alarme“, Empfänger-Host mit „MeshCore Zabbix-Empfaenger“, beide am richtigen Proxy
- [ ] Empfänger: Zabbix-Weiterleitung an, Proxy eintragen, „Testwert senden“ → OK, in Zabbix `meshcore.rx.heartbeat` Latest data
- [ ] Gateway: Kennung „im Alarmtext“, Regel mit „aktiv bis bestätigt“ auslösen → App zeigt Text mit `#Z1;…`, Empfänger-Status „An Zabbix übergeben 1“, Zabbix-Problem mit Alarmtext, App zeigt `@[Gateway] ACK n` vom Empfänger, Gateway `ACK n bestätigt (Empfänger)`, keine Wiederholung
- [ ] Entwarnung → Zabbix-Problem geschlossen
- [ ] Zabbix-Proxy stoppen → Alarm: kein ACK, Gateway wiederholt nach 5 min; Proxy starten → Empfänger liefert nach (≤ 30 s), ACK
- [ ] Host in Zabbix umbenennen → Empfänger zeigt „abgelehnt“, kein ACK
- [ ] Modus „eigener Zabbix-Kanal“: Alarmkanal ohne Kennung, Zabbix-Kanal mit; Empfänger-Kanalfilter auf Zabbix-Kanal

## 13. Fernkonsole und entfernte Repeater (E42, 0.10.0) – braucht einen zweiten Repeater mit bekanntem Passwort
- [x] Konsole → Zielliste zeigt Repeater aus Adverts (z. B. Nachbar A1B2C3D4) mit Hops und Alter
- [x] Anmeldung mit falschem Passwort → nach ≤ 45 s „keine Antwort (Passwort falsch …)“
- [x] Anmeldung mit Admin-Passwort → „angemeldet als Admin“ (Flood/direkt, Zeit notieren)
- [x] `ver`, `get radio`, `neighbors`, `stats-core` → Antworten mit `[Name]`, Laufzeit je Befehl notieren; zweiter Befehl geht direkt (Pfad gelernt)
- [x] `get prv.key` → Antwort nur in der Konsole, nicht im Ereignis-Log
- [ ] Gast-Anmeldung → CLI-Befehl abgelehnt mit Hinweis
- [x] Abmelden → Konsole wieder lokal (`ver` zeigt Gateway-Version)
- [x] Überwachung: Repeater (per Funk) mit Gast-Passwort → nach ≤ 1 min Akku/Temperatur/Laufzeit/Rauschen; Werte mit App vergleichen
- [x] Regel „Akku über (aktueller Wert − 0,5 V)“ → Meldung im Alarmkanal sofort nach Speichern; Regel wieder löschen
- [-] (übersprungen: Ziel nicht abschaltbar) Ziel-Repeater ausschalten → nach Fehlversuchen „nicht erreichbar“ (Dauer notieren); einschalten → „wieder erreichbar“
- [x] Ziel-Repeater neu starten → nächste Abfrage meldet sich neu an (Status kommt), Laufzeit klein
- [x] Paket-Log: je Abfrage nur die erwarteten Pakete (ANON_REQ nur bei Neuanmeldung, REQ ×2)
- [ ] 24 h laufen lassen: Heap/PSRAM stabil, keine Abstürze

- Ergebnis 2026-10-17 (SenseCap Solar A1B2C3D4, v1.17.1, 0 Hops, SNR 13): Zielliste erst nach Fix (Nachbarsuche,
  fbacdce); falsches Passwort → „keine Antwort“ nach 24 s; Admin-Login Flood 1,4 s, danach direkt 1,4 s; `board`/`ver`/
  `get radio` je 1–2 s. `stats-core`/`stats-radio` → „Unknown command“: in MeshCore nur seriell (CommonCLI,
  sender_timestamp == 0), kein Gateway-Fehler. Gast: Repeater hat kein Gast-Passwort → entfällt. Überwachung: erste
  Werte 4 s nach Speichern (4,09 V, 9,2 °C, −115 dBm, direkt 3,1 s); bestehende Sitzung → kein ANON_REQ, nur REQ
  Status (Antwort per PATH) + REQ Telemetrie (RESPONSE). Regel Akku > 3,59 V → Alarm sofort, Regel gelöscht.
  Neustart des Ziels: nächste Abfrage ohne Neuanmeldung (Repeater speichert die ACL im Flash), Laufzeit 0,05 h;
  sein Advert danach ersetzte den vorläufigen Namen A1B2C3D4 durch DE-XX-ORT01.
  `get prv.key`: v1.17.1 kennt den Befehl nicht („??: prv.key“), Antwort trotzdem nur in der Konsole (Filter
  nach Befehl), im Ereignis-Log nur Befehl + Hinweis.
  Aus-/Einschalten übersprungen (Repeater nicht abschaltbar; Ablauf im UI-Test mit Mock abgedeckt). Offen: 24 h.

## 14. Kanal-API (E43, 0.10.0)
- [x] System → Kanal-API: „Schlüssel erzeugen“ → eingeschaltet, Schlüssel anzeigen/verbergen
- [x] `curl -H "X-API-Key: <Schlüssel>" http://<gateway>/api/v1/channels` → alle Kanäle, keine Kanalschlüssel
- [ ] `…/api/v1/messages?since=0` → Nachrichten mit Absender/Text; Testnachricht aus der App erscheint mit `dir: rx`, Gateway-Alarm mit `dir: tx`
- [ ] Ohne/mit falschem Schlüssel → 401; „Ausschalten“ → 403
- [ ] Gateway neu starten → `boot` ändert sich
- [x] Schlüssel steht nicht im Ereignis-Log
- [ ] E44: „Senden erlauben in“ Testkanal → `curl -H "X-API-Key: …" -d channel=<Kanal> -d "text=Test äöü ⚠" http://<gateway>/api/v1/send` → Nachricht in der App mit Umlauten/Emoji; anderer Kanal → 403; 11. Nachricht in der Stunde → 429
- Ergebnis 2026-10-17: 4 Kanäle mit Art/Scope, keine Schlüssel; ohne/falscher Schlüssel 401, Bearer 200;
  `messages?since=0` → Gateway-Sendungen und Alarm mit `dir: tx`; Senden in Public (nicht frei) 403, in haus-alarm 200
  „API-Test äöüß ⚠ 📡“ unverändert zurück und im Log als „API … von 10.10.0.182“; Schlüssel nicht im Log.
  Offen: App-Nachricht als `dir: rx`, Ausschalten → 403, `boot` nach Neustart, 429.

## 15. Akku-Anzeige (E46, 0.11.0) – braucht 1S-LiPo mit passendem Stecker + Multimeter
- [x] Ohne Akku, an USB: Status „kein AKKU“ (Grund notieren), Display-Fußzeile „kein AKKU“; `/api/status` →
      `battery.mv`, `last_mv`, `spread_mv` über ein paar Minuten notieren (stimmen die Grenzwerte in `BatteryLogic.h`?)
- [x] Akku anstecken (an USB): nach ≤ 1 min „AKKU vorhanden“, Ereignis-Log-Eintrag; Spannung mit Multimeter am Akku
      vergleichen (an USB = Ladespannung) – *Erkennung ja; Multimeter-Vergleich offen (siehe Ergebnis)*
- [ ] USB abziehen (Akkubetrieb): Gateway läuft weiter, Spannung ≈ Multimeter (±0,1 V), Ladezustand plausibel;
      sonst `set adc.multiplier` abgleichen
- [ ] Akku im Betrieb abziehen (an USB): nach ≤ 1 min „kein AKKU“ + Log-Eintrag
- [ ] Regel „Gateway (intern) · Akku < (aktueller Wert + 0,1 V)“ → Meldung; ohne Akku ist der Messwert nicht wählbar
- [ ] App/anderer Repeater: Status-Abfrage des Gateways liefert dieselbe Spannung (MeshCore `batt_milli_volts`)
- Ergebnis 2026-11-20 (Gerät 1, ohne Akku, an USB, 3 min): konstant 4384 mV, `spread_mv` 0 → „kein AKKU (zu hoch)“.
  Nur 34 mV über der Grenze 4350 mV; der Lader ohne Akku schwankt nicht, das Kriterium „Spread > 250 mV“ greift hier also nicht.
- Ergebnis 2026-11-22 (Gerät 2, Akku fest verbaut, dauerhaft an USB, 0.11.0 per OTA): Ereignis-Log 12 s nach dem Start
  „AKKU vorhanden (3.98 V, ca. 74 %)“; danach 4 min lang durchgehend „AKKU vorhanden“, 4034–4042 mV, `spread_mv` 0–105,
  81 %, Spannung steigt (Akku lädt). Image gültig, kein Absturz. → Erkennung mit Akku an USB funktioniert.
  Am Gerät 2 nicht testbar (Akku unzugänglich): Anstecken/Abziehen im Betrieb, Akkubetrieb ohne USB, Multimeter-Abgleich.
  Offen: Anzeige bei voll geladenem Akku (Ladeschlussspannung ~4,2 V, sollte unter 4350 mV bleiben), Regel-Test, App-Gegenprobe.

## 16. Akku-Einstellung und Entflattern (E48, 0.13.0)
- [x] .151 (ohne Akku, an USB), Einstellung *automatisch*: nach ≤ 2 min „kein AKKU oder voll geladen“ mit Spannung,
      Display „kein AKKU/voll“, Regel-Messwert `gateway.battery` nicht wählbar; Ereignis-Log genau ein Eintrag
- [x] .151 Einstellung *nein*: sofort „kein AKKU (Einstellung)“, Display ohne Akku-Feld, Log „Einstellung Akku verbaut: nein“;
      nach Neustart weiter *nein*
- [ ] .79.5 (Akku verbaut): *automatisch* → 24 h Ereignis-Log ohne Flattern (vorher ~45 Wechsel/Tag); Einstellung *ja* → Prozentwert
- [ ] Sicherung erstellen → enthält `"battery"`; auf Gerät mit anderer Einstellung einspielen → übernommen
- Ergebnis 2026-11-30 (0.13.0 per OTA auf .151 und .79.5, beide app1 gültig): .151 *automatisch* → nach 57 s genau ein
  Log-Eintrag „kein AKKU oder voll geladen (4.26 V, ruhig)“, vorher kein „vorhanden“; `spread_mv` 0. Danach *nein* gesetzt →
  sofort `state` off, Log „Einstellung Akku verbaut: nein“. Neustart-Persistenz, Display und Regel-Liste noch nicht angesehen.
  .79.5 *automatisch*: „AKKU vorhanden (4.07 V, ca. 84 %)“ 17 s nach dem Start; 24-h-Beobachtung Flattern läuft.
- 2026-11-30 Neustart .151 per `/api/reboot`: Einstellung bleibt *nein* (`state` off), Image gültig. Display: .151 hat
  keins mehr (User) – Display-Prüfung entfällt dort.
- **Ergebnis: NICHT BESTANDEN – 0.13.0 am 2026-12-04 zurückgezogen** (aus Web-Flasher und Release-Dateien genommen).
  Befund: .79.5 (Heltec V4.3 ohne Display, mit Akku, LoRa- und WLAN-Antenne extern per U.FL, Nachbarn nur an der
  Empfangsgrenze, SNR −10 … −12 dB) ist unter 0.13.0 bei **jedem** Start praktisch taub: `recv` 0 **und**
  `recv_errors` 0 über Stunden, Rauschpegel −94 … −96 dBm statt −99 … −101 dBm, keine Nachbarn, `last_rssi`/`last_snr`
  bleiben ab kurz nach dem Start auf demselben Wert (z. B. −70 dBm / +17 dB) stehen. Ereignis-Log ohne Fehler oder
  Neustarts. .151 (gleiche Hardware, ohne Akku, starke Nachbarn, SNR ≈ +10 dB) lief mit 0.13.0 normal.

  | Lauf auf .79.5 (2026-11-30 … 12-04) | Partition | Ergebnis (je ≥ 15 min) |
  |---|---|---|
  | 0.13.0 (30.11. OTA, 01.12. Neustart, 03.12. 18:45 OTA) | app1 | taub |
  | 0.13.0 (03.12. 22:14) | app0 | taub |
  | 0.12.0 (02.12., 03.12. 19:59 und 22:30, 03.12. 23:57) | app0 und app1 | empfängt nach wenigen Minuten |
  | Test 1: 0.12.0 aus dem Tag neu gebaut (nur Build-Zeit/Prüfsumme anders) | app1 | empfängt (abends schwach) |
  | Test 2: 0.13.0, aber Akku-Code, Weboberfläche und Display-Fußzeile von 0.12.0 | app0 | empfängt |
  | Test 3: 0.13.0 ohne `battery::begin()` | app1 | taub |
  | Test 4: 0.13.0, nur Weboberfläche und Display-Fußzeile von 0.12.0 | app0 | taub |
  | 0.13.0 mit Einstellung *nein* (Akku-Messung aus, 19:15–19:59) | app1 | taub |

  Damit ausgeschlossen: Build-Umgebung, Partition, Versionsnummer/Webseite, Weboberfläche, Display, Akku-Start,
  Akku-Zustand (am 30.11. auch bei „AKKU vorhanden“ taub). Übrig: die geänderte Akku-Logik in `src/Battery.cpp` /
  `src/BatteryLogic.*`, obwohl sie weder Pins noch Funk anfasst – Verdacht: Speicher-Layout macht einen anderen
  Fehler (Überlauf o. ä.) wirksam. Nächste Schritte: Linker-Map Test 2 ↔ Test 4 vergleichen, Battery.cpp und
  BatteryLogic.cpp getrennt testen. Die Akku-Funktionen kommen erst nach Klärung in einer neuen Version wieder.

- **Fortsetzung 2026-12-04 – Ergebnis: Die Akku-Logik ist NICHT die Ursache, sondern die Lage des Codes im Flash.**
  Weitere Läufe auf .79.5 (je 5–15 min, „taub“ = `recv` 0 und `recv_errors` 0, `last_rssi` hängt bei −70 dBm):

  | Lauf auf .79.5 (2026-12-04) | CPU | Ergebnis |
  |---|---|---|
  | Test 5: Test 2 + 16 Byte Füll-Variable im RAM (verschiebt DRAM wie Test 4) | 240 MHz | empfängt (16 h über Nacht, ~91 Pakete/h) |
  | Test 6: 0.13.0, nur `spreadMv()` (Sortierung) wie 0.12.0 | 240 MHz | taub |
  | Test 7: Test 6 + Akku-Protokollierung wie 0.12.0 | 240 MHz | taub |
  | Test 8: nur `BatteryLogic.*` aus 0.13.0, Rest wie Test 2 | 240 MHz | taub |
  | **Test 9: Test 2 + nie ausgeführter Füllcode im Flash (+296 Byte Code, +64 Byte Konstanten)** | 240 MHz | **taub** |
  | Gegenprobe Test 2 direkt danach | 240 MHz | empfängt (1. Paket nach 1 min, 10 in 15 min) |
  | D9 / D2: Test 9 / Test 2 + Diagnose-Code (siehe unten) | 240 MHz | beide taub |
  | Test 9 mit 80 MHz | 80 MHz | Signal hängt nicht, aber nur 1 Paket in 5 min |
  | 0.13.0 mit 160 MHz | 160 MHz | taub |
  | 0.13.0 mit 80 MHz (nach 4 min abgebrochen) | 80 MHz | taub |

  - **Linker-Map Test 2 ↔ Test 8:** IRAM und DRAM byte-identisch (jede Adresse gleich), nur `.flash.text` +320 Byte
    und `.flash.rodata` +64 Byte; der Funk-Code (`SX126x::startReceive`, `readData`, SPI) liegt 200 Byte weiter
    hinten. Ein Speicherüberschreiber im RAM ist damit praktisch ausgeschlossen.
  - **Test 9 ↔ Test 2:** gleiche Logik, gleicher RAM, nur nie ausgeführter Füllcode im Flash – taub bzw. empfängt.
    Ob .79.5 hört, hängt also an der Lage des Codes im Flash (Timing), nicht am Inhalt einer Änderung. Jede
    künftige Version kann auf .79.5 zufällig taub sein.
  - **Diagnose-Build** (TCXO-Spannung, Fehlerregister, Register 0x8B5 und 0x8AC, FEM-Pins nach `radio_init` und
    minütlich ins Ereignis-Log): TCXO korrekt 1,8 V (kein Ausweichen auf Quarz), FEM-Pins wie erwartet
    (CSD=1, CTX=1 = LNA-Bypass bei `fem.rxgain off`, LDO=1, IO46=0), Register 0x8B5 = 0x05. Ab dem ersten
    Regelungs-Reset (`agc.reset.interval 60`, Funkchip schläft kurz) meldet der Chip `XOSC_START_ERR` (0x0020)
    und die erhöhte Empfangsverstärkung geht verloren (0x8AC 0x96 → 0x94). Weil auch die Diagnose-Version von
    Test 2 taub war, fehlt der Vergleich mit einem empfangenden Lauf; taub war das Gerät aber schon in der
    ersten Minute, also vor diesem Fehler. Der Chip-Status im Diagnose-Log (immer 0x00) ist wertlos:
    RadioLib `getStatus()` liest 0 Byte.
  - **CPU-Takt:** MeshCore drosselt den V4 auf 80 MHz, das Gateway läuft mit 240 MHz. 160 und 80 MHz beheben die
    Taubheit nicht zuverlässig.
  - **Stand:** Ursache ungeklärt, Tests am 2026-12-04 abgebrochen, 0.13.0 verworfen, .79.5 wieder auf 0.12.0.
    Vor jedem künftigen Release: Kurztest (15 min) auf .79.5, ob Pakete und Empfangsfehler ankommen.
    Ansätze für später: Wartezeiten im Funkpfad (FEM-Einschalten nur 1 ms, Aufwachen aus dem Schlaf beim
    Regelungs-Reset), `agc.reset.interval 0` als Versuch, Verhalten an MeshCore melden.

## 17. 0.14.0 mit MeshCore 1.19.0 (E51)

- **15-min-Kurztest auf .79.5 (2026-12-25, OTA von 0.12.0, app0, Image nach 60 s gültig): BESTANDEN, nicht taub.**
  recv 10, Empfangsfehler 12, sent 11, NF −95 bis −99, kein Neustart, kein Aussetzer. Einstellungen, Kanäle und
  Zugriffsliste vor/nach identisch.
- **Noch nicht bewertet: Empfangsmenge.** 0.12.0 hatte davor im Schnitt über 16 Tage 25 Pakete und 18 Fehler je 15 min. Eine
  einzelne Viertelstunde sagt dazu nichts Sicheres → nach 24 h erneut vergleichen.
- Speicherabzug von .79.5 (Panic 2026-12-09 unter 0.12.0): Task `ping`, Adresse 0x234 = gleiches Bild wie der in E50
  behobene Fehler. Karten-Upload lief einmal ohne Absturz, Stack frei min. 21240 B.
- [x] Dauerlauf auf .79.5 (2026-12-27, 44,1 h): 0 Neustarts, kein neuer Absturz, Heap min. 79 KB, ein WLAN-Aussetzer von 1 s.
  Empfang je 15 min: recv 10,4 / err 12,6 gegenüber 25,2 / 17,6 unter 0.12.0 (391 h), Rauschpegel −96 statt −100 dBm
  (Einzelwerte). Ursache offen (Feiertagsverkehr oder Firmware), Gegenprobe mit 0.12.0 nicht gemacht.
  **Freigabe als bewährt durch den User am 2026-12-27.**
- [ ] V4-R8: nur gebaut, nicht auf Hardware getestet

## 18. 0.16.1 Paketpfade (E53)

- [x] 15-min-Kurztest auf .77.4 (2026-12-31, 0.16.0, OTA von 0.14.1): recv 42, err 0, kein Neustart, Einstellungen gleich, PSRAM frei
  1,51 MB. Vergleich dort: 0.14.0 72 in 15 min, 0.14.1 im Schnitt 32 über 30 h. 6 Nachrichten, alle mit Pfad, Hop-Zahl passt;
  Namen/Positionen noch 0 von 33, weil das Verzeichnis leer beginnt
- [x] Kurztest auf .79.5 (2026-12-31, OTA von 0.14.0), Stand bei der Veröffentlichung nach 11 min: recv 6, err 5, kein Neustart,
  nicht taub (0.14.0 dort im Schnitt über 99 h: 6,5 / 5,7 je 15 min). Import von 24 Repeatern mit Position übernommen
- [ ] Pfade am Gerät: Hop-Zahl passt zur Nachricht, Namen erscheinen, sobald Adverts gehört wurden
- [ ] Verzeichnis übersteht einen Neustart (frühestens 10 min nach dem Start gesichert)
- [ ] Eigene Nachricht: Echos der Repeater erscheinen
- [ ] Karte im echten Browser: Kacheln, Verschieben, Zoom, Handy
- [ ] Vor einer Freigabe: Empfangsvergleich gegen 0.14.0 auf .79.5 (60 min) und 24-h-Lauf
