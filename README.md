# MeshCore-Gateway für Heltec WiFi LoRa 32 V4

MeshCore-Repeater mit WLAN: Weboberfläche für alle MeshCore-Einstellungen, Webkonsole für die
offizielle CLI, Kanäle senden und empfangen, Grenzwert-Meldungen von Sensormetern und Ping-Zielen
in MeshCore-Kanäle, Firmware-Update per Web mit Board-Prüfung und Rollback.

Aktuelle bewährte Version: **0.14.0** (auf Basis von MeshCore **repeater-v1.19.0**),
für Heltec WiFi LoRa 32 V4 und V4-R8.
**In Test:** 0.16.1 mit Pfadansicht auf OpenStreetMap (V4 und V4-R8, siehe unten).
**Ungetestet:** 0.16.2 (wie 0.16.1, dazu Projektname und GitHub-Links in der Oberfläche), auch für den Heltec WiFi LoRa 32
**V3** (Lite-Variante, siehe unten).
Im Web-Flasher sind diese und auch ältere Versionen wählbar, vorausgewählt ist die bewährte.

## Funktionen

**Repeater**
- Vollwertiger MeshCore-Repeater (offizielle Firmware als Grundlage, unverändertes Funkverhalten)
- Alle Repeater-Einstellungen in der Weboberfläche, Profilprüfung „wie empfohlen“ mit Hinweisen
- Regionen anlegen und prüfen, Nachbarn-Tabelle mit SNR
- Webkonsole für die offizielle MeshCore-CLI, Paket- und Ereignis-Log

**Kanäle**
- Gruppenkanäle (öffentlich, Hashtag oder eigener Schlüssel) anlegen, Nachrichten lesen und senden
- Senden mit Region (Scope), Anzeige von SNR und Hops
- Pfad jeder Kanalnachricht: über welche Repeater sie kam, als Kette und auf der Karte (ab 0.16.1)

**Überwachung und Alarme**
- Sensormeter im LAN abfragen, Regeln mit Grenzwerten, Meldung in einen MeshCore-Kanal
- Ping-Check für beliebige Geräte im Netz (erreichbar / nicht erreichbar)
- Chiptemperatur des Gateways als eigener Messwert
- Sendelimit, Texte mit Platzhaltern, Meldung auch bei Rückkehr in den Normalbereich

**Betrieb**
- Firmware-Update per Weboberfläche mit Board- und Versionsprüfung, automatischer Rollback bei Absturz
- Web-Flasher im Browser (Chrome/Edge) mit Versionsauswahl und Erkennung V4 / V4-R8 / V3 (V3 mit Bestätigung)
- WLAN-Einrichtung über Hotspot, Hostname folgt dem Gerätenamen, NTP-Zeit
- Statusseiten auf dem OLED-Display, Sicherung und Wiederherstellung der Einstellungen
- Eintrag in die öffentliche Karte map.meshcore.io – eigener Knoten und gehörte Repeater, manuell oder automatisch

## Neu in 0.9.0

- **Alarme „aktiv bis bestätigt“:** Wichtige Meldungen bekommen eine Nummer (`[ACK 3] …`) und werden
  nach 5, 15 und 30 Minuten wiederholt, bis jemand im Kanal mit `ACK 3` antwortet oder in der
  Weboberfläche bestätigt. Die Bestätigung wird im Kanal mit Namen quittiert.
- **Feste IP-Adresse:** IP, Maske, Router und DNS frei einstellbar. Vor dem Umschalten prüft das Gateway
  per ARP und Ping, ob die Adresse schon belegt ist, und fällt bei Problemen sicher auf DHCP zurück.
- **Zabbix-Anbindung:** Alarme tragen eine maschinenlesbare Kennung. Ein zweites Gateway mit derselben
  Firmware empfängt sie per Funk und leitet sie an Zabbix weiter (Trapper). Zabbix-Probleme öffnen und
  schließen sich automatisch, die Annahme wird per ACK im Kanal bestätigt. Vorlage für Zabbix 7 liegt bei.
- **Speicheranzeige:** freier Heap mit Tiefststand seit dem Start und PSRAM-Belegung im Status.

## Neu in 0.10.0

- **Fernkonsole:** andere Repeater im Mesh per CLI verwalten, direkt im Konsolen-Tab. Ziel aus der Nachbarsuche
  und empfangenen Adverts wählen, mit dem Admin-Passwort anmelden, Befehle gehen per Funk.
- **Entfernte Repeater überwachen:** Akku, Temperatur, Laufzeit und Rauschen anderer Repeater regelmäßig per Funk
  abfragen (Gast-Passwort genügt). Grenzwerte, Neustart-Erkennung und „nicht erreichbar“ melden in den Alarmkanal.
- **Kanal-API:** Kanäle und Nachrichten für andere Systeme im LAN abrufbar, geschützt mit einem API-Schlüssel, der
  auf dem Gerät erzeugt wird – z. B. zum Weiterleiten eines Kanals nach Telegram. Optional Senden in einen
  freigegebenen Kanal (max. 10 pro Stunde), etwa für Unwetter- und Katastrophenwarnungen (DWD, NINA/KATWARN).

## Neu in 0.14.0

- **MeshCore 1.19.0** (vorher 1.18.0) mit RadioLib 7.8.1. Darin unter anderem: Fehler behoben, durch den lange
  Konsolenantworten Speicher überschreiben konnten; neue Anmeldungen verdrängen keinen Admin mehr aus der vollen
  Zugriffsliste; Pakete ohne Prüfsumme werden verworfen; Nur-Lese-Passwort `ro.password`.
- **Zwei Abstürze behoben:** im Ping-Check bei nicht erreichbaren Zielen und beim Eintragen in die öffentliche Karte.
- **Absturz-Auswertung:** Nach einem Absturz stehen Stelle und Aufrufkette als `CRASH` im Ereignis-Log.
- **Geändert:** Admin-, Gast- und Nur-Lese-Passwort müssen verschieden sein. Anmeldungen mit Gast- oder
  Nur-Lese-Passwort gelten nur noch bis zum nächsten Neustart des Gateways.
- **Teststand:** Auf einem Heltec V4.3 lief 0.14.0 über 44 Stunden (25.–27.12.) ohne Neustart und ohne Absturz. In dieser
  Zeit kamen dort weniger Pakete an als zuvor mit 0.12.0 (10 statt 25 je 15 Minuten); ob das am Feiertagsverkehr oder an der
  Firmware liegt, ist nicht geklärt. Die Variante **V4-R8 ist nur gebaut, nicht auf Hardware getestet**.

## Neu in 0.16.2

- **Projektname in der Kopfzeile:** steht mittig über der Weboberfläche und führt zur Projektseite auf GitHub.
- **System → Firmware-Update:** Links zu den Firmware-Dateien und zur Projektseite auf GitHub.
- **Für alle Boards:** V4, V4-R8 und V3 (Lite). Der V3 bekommt damit denselben Stand wie die anderen, aber weiterhin ohne
  Pfadansicht und ohne Eintrag in die öffentliche Karte, dafür fehlt ihm der Speicher.
- **UNGETESTET auf Geräten:** Gegenüber 0.16.1 ist nur die Weboberfläche geändert, geprüft am PC. Auf einem echten V3 oder
  V4-R8 lief bisher noch keine Version mit diesen Funktionen.

## Neu in 0.16.1

- **Pfadansicht:** Hinter jeder Kanalnachricht öffnet ein Symbol den Weg, den sie genommen hat: Repeater für Repeater mit
  Laufzeit, SNR und RSSI. Kam die Nachricht mehrfach an, sind bis zu 4 Wege gespeichert und einzeln wählbar. Bei selbst
  gesendeten Nachrichten siehst du, welche Repeater sie hörbar weitergegeben haben.
- **Auf OpenStreetMap:** Die Wege erscheinen auf einer Karte, soweit die Positionen der Repeater bekannt sind. Die
  Kartenbilder lädt der **Browser** beim Öffnen der Ansicht direkt von OpenStreetMap, das dabei die IP-Adresse und den
  Kartenausschnitt sieht. Ohne Internet bleibt die Kette sichtbar.
- **Verzeichnis gehörter Repeater:** Namen und Positionen kommen aus den Adverts und überstehen einen Neustart (bis zu
  256 Einträge). Es beginnt leer, bis dahin stehen dort Kennungen wie `A1B2C3`. Passt eine Kennung zu mehreren Repeatern,
  wird das angezeigt und nicht geraten. Eine Liste lässt sich per HTTP einspielen (Admin-Handbuch §6).
- **Kanalspeicher 500 statt 200 Nachrichten** (weiterhin nur bis zum nächsten Neustart).
- **Teststand:** Kurztests auf zwei Heltec V4 bestanden, ein Dauerlauf steht noch aus. Die Variante **V4-R8 ist nur
  gebaut, nicht auf Hardware getestet**. Für den V3 (Lite) gibt es keine 0.16.1, ihm fehlt der Speicher für die Pfade.

## Neu in 0.15.0 (nur Heltec V3, ungetestet)

- **Lite-Variante für den Heltec WiFi LoRa 32 V3.** Der V3 hat kein PSRAM, deshalb sind die Protokoll-Puffer kleiner
  und der **Eintrag in die öffentliche Karte fehlt**. Die übrigen Funktionen sind enthalten.
- **UNGETESTET:** Die Firmware ist nur gebaut und lief **noch auf keinem echten V3**. Ob der Arbeitsspeicher im
  Dauerbetrieb reicht, ist offen. Nur zum Ausprobieren; Rückmeldungen gern als GitHub-Issue.
- **Sendeleistung:** voreingestellt 22 dBm (ca. 160 mW, der V3 hat keinen Zusatzverstärker). Antenne vor dem Einschalten
  anschrauben und die erlaubte Leistung prüfen.
- **Für V4 und V4-R8 gibt es keine 0.15.0** und keine Lite-Variante; dort ist 0.14.0 die bewährte Version.

## 0.13.0 zurückgezogen (2026-12-04)

0.13.0 (Einstellung „Akku verbaut“, Akku-Anzeige ohne Flattern) konnte **nicht erfolgreich getestet** werden und ist
aus dem Web-Flasher und den Release-Dateien genommen. **Bitte 0.14.0 verwenden**; wer 0.13.0 installiert hat, spielt
0.14.0 per System → Firmware-Update ein (Einstellungen bleiben erhalten).

Grund: Auf einem der beiden Testgeräte (Heltec V4.3 mit Akku, Empfang nahe der Grenze, SNR −10 … −12 dB) war das
Gateway unter 0.13.0 bei jedem Start praktisch taub – 0 empfangene Pakete und 0 Empfangsfehler über Stunden,
Rauschpegel ca. 5 dB höher (−95 statt −100 dBm), kein Nachbar-Repeater mehr. Mit 0.12.0 empfing dasselbe Gerät
jedes Mal nach wenigen Minuten wieder. Das zweite Testgerät (ohne Akku, starke Nachbarn) lief mit 0.13.0 normal.
Die Eingrenzung (Details: [HW-Testplan §16](docs/hw-testplan.md)) schließt Build-Umgebung, Partition, Versionsnummer,
Weboberfläche, Display und den Akku-Start aus. Weitere Tests zeigten: Auch die Akku-Logik selbst ist es nicht –
schon nie ausgeführter Füllcode, der nur die Lage des Programmcodes im Flash verschiebt, macht das Gerät taub. Die
Ursache liegt damit in einem zeitkritischen Verhalten im Funkpfad und ist noch ungeklärt; 0.13.0 ist verworfen.
Die Akku-Funktion kommt in einer späteren Version wieder.

## Neu in 0.12.0

- **Öffentliche Karte:** Das Gateway trägt sich und die von ihm gehörten Repeater und Room-Server selbst in die
  öffentliche MeshCore-Karte [map.meshcore.io](https://map.meshcore.io) ein – ohne Companion-App. Unter System →
  Öffentliche Karte: „Eigenen Eintrag listen“, „Bekannte Repeater listen“ und ein Feld „Automatisch melden alle N
  Stunden“ (Standard 6, 0 = aus; gemeldet wird kurz nach dem Start und danach im Intervall). Dazu ein eigener
  Upload-Schlüssel, der auf dem Gerät erzeugt und neu gewürfelt werden kann. Hochgeladen werden nur knotensignierte
  Adverts; der Eintrag erscheint öffentlich im Internet.

## Neu in 0.11.0

- **Akku-Anzeige:** Ein LiPo am internen Akku-Stecker wird erkannt. Status-Seite und Display zeigen
  „AKKU vorhanden“ mit Spannung und geschätztem Ladezustand oder „kein AKKU“. Die Akkuspannung steht als Messwert
  `gateway.battery` für Regeln (z. B. Akku unter 3,5 V → Meldung) bereit, aber nur mit erkanntem Akku.
  Hängt das Gateway an USB, zeigt die Spannung die Ladespannung; der Ladezustand ist dann zu hoch.

## Neu in 0.10.2

- **Sicherheit:** Webserver-Bibliothek ESPAsyncWebServer 3.10.3 → 3.12.1. Behebt CVE-2026-62966: Ein kaputter
  Multipart-Upload an die Firmware-Update-Route konnte das Gateway abstürzen lassen (Neustart); vermutlich auch
  ohne Anmeldung, weil die Bibliothek den Upload vor der Login-Prüfung zerlegt (nicht nachgestellt). Sonst keine
  Änderungen gegenüber 0.10.1.

## Neu in 0.10.1


- **Heltec V4.3 (FEM KCT8103L) und V4.2 (GC1109):** Die Empfehlung wertet `radio.fem.rxgain` auf V4.2 als
  „nicht vorhanden“ statt als Abweichung. Das wirkungslose Feld „FEM-Sendeverstärker“ ist entfernt. Hinweis zum
  FEM-Empfangsverstärker nach Messung auf V4.3: Er hebt Signal und Rauschen gleich (kein SNR-Gewinn), daher aus.

## Installieren

**Admin-Handbuch** (Installation, Erstinbetriebnahme, **Regionen**, Betrieb, Updates): [`docs/admin-guide.md`](docs/admin-guide.md)

**Web-Flasher:** https://peterhagelhof7-cmd.github.io/esp-meshcore-gateway/

Chrome oder Edge am Computer, Board per USB anschließen. Der Flasher prüft vor dem Schreiben, welches
Board angeschlossen ist (ESP32-S3 mit 16 MB Flash; 2 MB PSRAM = V4, 8 MB PSRAM = V4-R8; ohne PSRAM mit 8 MB Flash = V3 Lite nach Bestätigung), und spielt nur
die dazu passende Firmware auf. Danach öffnet das Gateway den WLAN-Hotspot `installer` (Passwort
`installer`), Einrichtung unter http://192.168.4.1.

Updates eines laufenden Gateways: Weboberfläche → System → Firmware-Update (behält alle Einstellungen).

## Bauen

PlatformIO, Envs `gateway_heltec_v4` und `gateway_heltec_v4_r8`. MeshCore liegt als Submodul in
`external/MeshCore` (`git clone --recursive`).

- Host-Tests: `tools\host-test.ps1 -Build`
- Web-UI-Test gegen Mock: `tools/webui-test` (`README.md` dort)
- Flasher-Dateien aktualisieren: `tools\flasher-update.ps1 -Build` (neue Version als „in Test“, ältere bleiben
  wählbar), nach Bewährung `-Promote <Version>`, alte mit `-Remove <Version>`; danach `docs/fw/` committen
  und die Download-Links in `docs/admin-guide.md` Abschnitt 7 anpassen
- GitHub-Release mit OTA-Dateien (bei **jeder** Version, nach Tag-Push): `tools\github-release.ps1` hängt die
  `firmware.bin` beider Boards als `meshcore-gateway-heltec-v4[-r8]-<Version>.bin` an (in Test = Pre-release),
  nach Bewährung `tools\github-release.ps1 -Promote <Version>`

Kanal-API für andere Systeme (ab 0.10.0): [`docs/api.md`](docs/api.md).

Planung und Entscheidungen: [`docs/planung.md`](docs/planung.md), [`docs/entscheidungen.md`](docs/entscheidungen.md).

## Lizenz

GPL-3.0 (`LICENSE`). MeshCore-Anteile stehen unter MIT, siehe `NOTICE`.
