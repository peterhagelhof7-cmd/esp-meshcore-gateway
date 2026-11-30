#pragma once

#include <stdint.h>

// Akku-Erkennung (docs/entscheidungen.md E46, E48), ohne Arduino-Abhängigkeiten,
// damit sie auf dem Host getestet werden kann (test/host/battery_test.cpp).
//
// Der V4 misst VBAT über einen Spannungsteiler (GPIO1, Freigabe GPIO37). Ohne
// Akku hängt an diesem Knoten nur der Ausgang des Laderegler-ICs (CN3165): Er
// liefert dann entweder (fast) nichts, eine Spannung über der
// Ladeschlussspannung eines LiPo, springt – oder liegt je nach Platine ruhig bei
// ca. 4,25 V und ist damit von einem voll geladenen Akku nicht zu unterscheiden
// (E48). Der Status-Ausgang CHRG des Ladereglers treibt nur die Lade-LED und ist
// an keinen GPIO geführt (Schaltplan HTIT-WB32LAF V4.3), taugt also nicht zur
// Erkennung. Deshalb gibt es zusätzlich die Einstellung "Akku verbaut".
namespace batt {

enum class State : uint8_t { Checking, Present, Absent, FullOrNone, Disabled };
enum class Reason : uint8_t { None, TooLow, TooHigh, Unstable };
// Einstellung "Akku verbaut" (E48): automatisch erkennen, fest ja, fest nein.
enum class Mode : uint8_t { Auto = 0, Yes = 1, No = 2 };

static const int WINDOW = 12;            // Messungen im Fenster (alle 5 s = 1 min)
static const int MIN_SAMPLES = 3;        // vorher "wird geprüft"
static const int DEBOUNCE = 3;           // so oft hintereinander, bevor der Zustand wechselt
// Aus "vorhanden" wegen Schwankung erst nach so vielen Messungen in Folge
// (60 × 5 s = 5 min). Senden (LoRa/WLAN) zieht die Akkuspannung kurz herunter;
// das darf die Anzeige nicht flattern lassen (E48).
static const int DEBOUNCE_UNSTABLE = 60;
// "kein AKKU oder voll geladen" erst nach so vielen Messungen in Folge (1 min).
static const int DEBOUNCE_FULL = 12;
static const uint16_t LOW_MV = 2500;     // darunter: kein Akku (leer gelaufener LiPo schaltet bei ~2,5-3,0 V ab)
static const uint16_t HIGH_MV = 4350;    // darüber: kein Akku (LiPo lädt bis 4,20 V, Toleranz der Messung)
static const uint16_t SPREAD_MV = 250;   // größere Schwankung im Fenster: kein Akku
// Hoch und völlig ruhig = Ladeschluss: kein Akku oder voller Akku an USB (E48).
static const uint16_t FULL_MV = 4150;
static const uint16_t FULL_KEEP_MV = 4120;  // Hysterese: erst darunter wieder "vorhanden"
static const uint16_t FLAT_MV = 40;         // Schwankung (bereinigt) höchstens so groß
static const uint16_t FLAT_KEEP_MV = 80;

// Grobe Ladezustandsschätzung eines 1S-LiPo aus der Ruhespannung (0..100).
int percentFromMv(uint16_t mv);

class Monitor {
 public:
  void add(uint16_t mv);
  // Einstellung ändern; wirkt sofort (Auto beginnt die Erkennung neu).
  void setMode(Mode m);
  Mode mode() const { return _mode; }
  State state() const { return _state; }
  Reason reason() const { return _reason; }
  uint16_t avgMv() const;
  uint16_t lastMv() const { return _last; }
  // Schwankung im Fenster ohne den jeweils größten und kleinsten Einzelwert
  // (einzelne Einbrüche beim Senden zählen nicht).
  uint16_t spreadMv() const;
  int count() const { return _n; }

 private:
  void evaluate(State& s, Reason& r) const;
  int debounceFor(State target, Reason r) const;
  uint16_t _buf[WINDOW] = {};
  int _n = 0, _pos = 0;
  uint16_t _last = 0;
  Mode _mode = Mode::Auto;
  State _state = State::Checking;
  Reason _reason = Reason::None;
  State _cand = State::Checking;
  Reason _candReason = Reason::None;
  int _candCount = 0;
};

const char* stateText(State s);    // "AKKU vorhanden" / "kein AKKU" / ...
const char* stateKey(State s);     // "present" / "absent" / "full_or_none" / "off" / "checking" (API)
const char* reasonText(Reason r);  // Begründung für "kein AKKU"
const char* modeKey(Mode m);       // "auto" / "yes" / "no"
bool modeFromKey(const char* k, Mode& out);
const char* modeText(Mode m);      // "automatisch" / "ja" / "nein"

}  // namespace batt
