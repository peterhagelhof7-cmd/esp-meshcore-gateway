// Host-Test für src/BatteryLogic.cpp (tools/host-test.ps1), E46.
#include <cstdio>
#include <string>

#include "BatteryLogic.h"

using namespace batt;

static int fails = 0;
static void check(const std::string& name, bool ok, const std::string& info = "") {
  printf("%s %s%s%s\n", ok ? "PASS" : "FAIL", name.c_str(), info.empty() ? "" : " -> ", info.c_str());
  if (!ok) fails++;
}
static std::string st(const Monitor& m) { return stateKey(m.state()); }

int main() {
  setvbuf(stdout, nullptr, _IONBF, 0);

  // Ladezustand
  check("Prozent: 4,20 V = 100", percentFromMv(4200) == 100);
  check("Prozent: über 4,20 V = 100", percentFromMv(4300) == 100);
  check("Prozent: 3,84 V = 50", percentFromMv(3840) == 50);
  check("Prozent: 3,27 V = 0", percentFromMv(3270) == 0 && percentFromMv(3000) == 0);
  check("Prozent: zwischen Stützpunkten linear", percentFromMv(3925) > 65 && percentFromMv(3925) < 70,
        std::to_string(percentFromMv(3925)));
  {
    bool mono = true;
    for (int mv = 3200; mv < 4250; mv += 5) if (percentFromMv(mv) > percentFromMv(mv + 5)) mono = false;
    check("Prozent: monoton steigend", mono);
  }

  // Ruhiger Akku -> vorhanden, erst ab MIN_SAMPLES
  {
    Monitor m;
    m.add(3900);
    m.add(3905);
    check("vor MIN_SAMPLES: wird geprüft", m.state() == State::Checking, st(m));
    m.add(3895);
    check("Akku ruhig 3,9 V: vorhanden", m.state() == State::Present, st(m));
    check("Mittelwert", m.avgMv() == 3900, std::to_string(m.avgMv()));
    for (int i = 0; i < 30; i++) m.add(i % 2 ? 4180 : 4120);   // Laden an USB, leichte Welligkeit
    check("Akku lädt an USB (4,12-4,18 V): bleibt vorhanden", m.state() == State::Present, st(m));
  }

  // Ohne Akku: Lader springt
  {
    Monitor m;
    const uint16_t seq[] = {4200, 3600, 4400, 2900, 4300, 4100, 3200};
    for (uint16_t v : seq) m.add(v);
    check("springende Spannung: kein AKKU", m.state() == State::Absent, st(m));
    check("Grund: schwankt", m.reason() == Reason::Unstable);
  }
  // Ohne Akku: Ladeausgang über Ladeschluss
  {
    Monitor m;
    for (int i = 0; i < 5; i++) m.add(4480);
    check("4,48 V ruhig: kein AKKU (zu hoch)", m.state() == State::Absent && m.reason() == Reason::TooHigh, st(m));
  }
  // Ohne Akku: nichts am Teiler
  {
    Monitor m;
    for (int i = 0; i < 5; i++) m.add(120);
    check("0,12 V: kein AKKU (zu niedrig)", m.state() == State::Absent && m.reason() == Reason::TooLow, st(m));
  }

  // Entprellen (E48): ein einzelner Ausreißer zählt gar nicht (bereinigte Schwankung)
  {
    Monitor m;
    for (int i = 0; i < 12; i++) m.add(3950);
    m.add(3600);   // Sende-Einbruch
    for (int i = 0; i < 11; i++) m.add(3950);
    check("einzelner Einbruch: bleibt vorhanden", m.state() == State::Present, st(m));
    check("bereinigte Schwankung ignoriert Einzelwert", m.spreadMv() == 0, std::to_string(m.spreadMv()));
  }
  // Flattern (Befund .79.5, 11-24): wiederholte Einbrüche beim Senden -> bleibt vorhanden
  {
    Monitor m;
    for (int i = 0; i < 12; i++) m.add(3900);
    int wechsel = 0;
    State prev = m.state();
    for (int i = 0; i < 2000; i++) {
      uint16_t v = 3900 - (i % 50) / 5;          // langsame Entladung
      if (i % 17 == 0) v -= 320;                 // Messung fällt in einen Sendevorgang
      if (i % 23 == 0) v -= 290;                 // (.79.5: ~1 Paket je 110 s, Messung alle 5 s)
      if (i % 97 == 0) v += 300;                 // gelegentlicher Ausreißer nach oben
      m.add(v);
      if (m.state() != prev) { wechsel++; prev = m.state(); }
    }
    check("Akku unter Sendelast: kein Flattern", wechsel == 0 && m.state() == State::Present,
          std::to_string(wechsel) + " Wechsel, " + st(m));
  }
  // Aus "vorhanden" wegen Schwankung erst nach 5 min durchgehend
  {
    Monitor m;
    for (int i = 0; i < 12; i++) m.add(3950);
    const uint16_t seq[] = {4200, 3600, 4400, 2900, 4300, 4100, 3200};
    int n = 0;
    while (m.state() == State::Present && n < 200) { m.add(seq[n % 7]); n++; }
    check("Akku abgezogen (springt): kein AKKU erst nach >= 5 min", m.state() == State::Absent && n >= DEBOUNCE_UNSTABLE,
          std::to_string(n) + " Messungen");
    for (int i = 0; i < 12; i++) m.add(3950);
    check("danach wieder ruhig: AKKU vorhanden", m.state() == State::Present, st(m));
  }
  {
    Monitor m;
    for (int i = 0; i < 12; i++) m.add(3950);
    for (int i = 0; i < 12; i++) m.add(4480);   // abgezogen, Ladeausgang zu hoch
    check("abgezogen (zu hoch): schnell kein AKKU", m.state() == State::Absent && m.reason() == Reason::TooHigh, st(m));
  }
  {
    Monitor m;
    for (int i = 0; i < 12; i++) m.add(4480);
    check("Start ohne Akku", m.state() == State::Absent, st(m));
    for (int i = 0; i < 20; i++) m.add(3980);   // Akku angesteckt
    check("Akku angesteckt: nach Fensterwechsel vorhanden", m.state() == State::Present, st(m));
  }

  // E48: ruhig um 4,26 V (neues .151-Board ohne Akku) -> "kein AKKU oder voll"
  {
    Monitor m;
    bool sawPresent = false;
    for (int i = 0; i < 30; i++) {
      m.add(4262 + (i % 3) * 6);
      if (m.state() == State::Present) sawPresent = true;
    }
    check("4,26 V ruhig: kein AKKU oder voll", m.state() == State::FullOrNone, st(m));
    check("4,26 V ruhig: vorher nie kurz 'vorhanden'", !sawPresent);
    check("Key full_or_none", std::string(stateKey(m.state())) == "full_or_none");
  }
  {
    Monitor m;   // voller Akku, dann USB weg -> entlädt -> wieder vorhanden
    for (int i = 0; i < 30; i++) m.add(4200);
    check("voller Akku an USB: kein AKKU oder voll", m.state() == State::FullOrNone, st(m));
    for (int i = 0; i < 20; i++) m.add(4050);
    check("USB weg, Akku entlädt: AKKU vorhanden", m.state() == State::Present, st(m));
  }
  {
    Monitor m;   // .79.5-Muster: Akku lädt bei ~4,05 V -> bleibt vorhanden
    for (int i = 0; i < 40; i++) m.add(4069);
    check("Akku 4,07 V ruhig: vorhanden (unter FULL_MV)", m.state() == State::Present, st(m));
  }
  {
    Monitor m;   // Hysterese: kleine Welle um FULL_MV kippt nicht hin und her
    for (int i = 0; i < 30; i++) m.add(4160);
    int wechsel = 0; State prev = m.state();
    for (int i = 0; i < 200; i++) { m.add(i % 2 ? 4140 : 4170); if (m.state() != prev) { wechsel++; prev = m.state(); } }
    check("Welle um 4,15 V: höchstens ein Wechsel", wechsel <= 1, std::to_string(wechsel));
  }

  // E48: Einstellung "Akku verbaut"
  {
    Monitor m;
    m.setMode(Mode::No);
    for (int i = 0; i < 20; i++) m.add(3900);
    check("Einstellung nein: aus", m.state() == State::Disabled && std::string(stateKey(m.state())) == "off", st(m));
    m.setMode(Mode::Yes);
    check("Einstellung ja: sofort vorhanden", m.state() == State::Present, st(m));
    for (int i = 0; i < 20; i++) m.add(4480);
    check("Einstellung ja: bleibt vorhanden trotz 4,48 V", m.state() == State::Present, st(m));
    m.setMode(Mode::Auto);
    check("zurück auf automatisch: neu prüfen", m.state() == State::Checking, st(m));
    m.add(4480);
    check("automatisch: entscheidet mit vorhandenem Fenster", m.state() == State::Absent, st(m));
    Mode md;
    check("modeFromKey", modeFromKey("no", md) && md == Mode::No && !modeFromKey("x", md));
  }

  // Texte
  check("Text vorhanden", std::string(stateText(State::Present)) == "AKKU vorhanden");
  check("Text kein Akku", std::string(stateText(State::Absent)) == "kein AKKU");

  printf("%s (%d Fehler)\n", fails ? "FEHLER" : "OK", fails);
  return fails ? 1 : 0;
}
