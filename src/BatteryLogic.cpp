#include "BatteryLogic.h"

#include <string.h>

namespace batt {

int percentFromMv(uint16_t mv) {
  // Stützpunkte Ruhespannung -> Ladezustand (typische 1S-LiPo-Kurve)
  static const uint16_t MV[] = {4200, 4150, 4110, 4080, 4020, 3980, 3950, 3910, 3870, 3850, 3840,
                                3820, 3800, 3790, 3770, 3750, 3730, 3710, 3690, 3610, 3270};
  static const uint8_t PCT[] = {100, 95, 90, 85, 80, 75, 70, 65, 60, 55, 50,
                                45, 40, 35, 30, 25, 20, 15, 10, 5, 0};
  static const int N = sizeof(MV) / sizeof(MV[0]);
  if (mv >= MV[0]) return 100;
  if (mv <= MV[N - 1]) return 0;
  for (int i = 1; i < N; i++) {
    if (mv >= MV[i]) {
      // linear zwischen den Stützpunkten i-1 (höher) und i
      int span = MV[i - 1] - MV[i];
      int p = PCT[i] + (int)(PCT[i - 1] - PCT[i]) * (mv - MV[i]) / span;
      return p;
    }
  }
  return 0;
}

uint16_t Monitor::avgMv() const {
  if (!_n) return 0;
  uint32_t sum = 0;
  for (int i = 0; i < _n; i++) sum += _buf[i];
  return (uint16_t)(sum / _n);
}

uint16_t Monitor::spreadMv() const {
  if (_n < 2) return 0;
  // Werte sortieren und je Seite die extremsten verwerfen: ab 8 Messungen je 2,
  // ab 4 je 1, sonst keine. Ohne Akku springt die Spannung bei fast jeder
  // Messung, das bleibt sichtbar; einzelne Sende-Einbrüche nicht.
  uint16_t v[WINDOW];
  for (int i = 0; i < _n; i++) v[i] = _buf[i];
  for (int i = 1; i < _n; i++) {   // Insertion-Sort, max. 12 Werte
    uint16_t x = v[i];
    int j = i - 1;
    while (j >= 0 && v[j] > x) { v[j + 1] = v[j]; j--; }
    v[j + 1] = x;
  }
  int k = _n >= 8 ? 2 : _n >= 4 ? 1 : 0;
  return v[_n - 1 - k] - v[k];
}

void Monitor::evaluate(State& s, Reason& r) const {
  uint16_t avg = avgMv();
  uint16_t sp = spreadMv();
  r = Reason::None;
  if (avg < LOW_MV) { s = State::Absent; r = Reason::TooLow; return; }
  if (avg > HIGH_MV) { s = State::Absent; r = Reason::TooHigh; return; }
  if (sp > SPREAD_MV) { s = State::Absent; r = Reason::Unstable; return; }
  bool keep = _state == State::FullOrNone;
  if (_n >= WINDOW && avg >= (keep ? FULL_KEEP_MV : FULL_MV) && sp <= (keep ? FLAT_KEEP_MV : FLAT_MV)) {
    s = State::FullOrNone;
    return;
  }
  s = State::Present;
}

int Monitor::debounceFor(State target, Reason r) const {
  if (_state == State::Present && target == State::Absent && r == Reason::Unstable) return DEBOUNCE_UNSTABLE;
  if (target == State::FullOrNone) return DEBOUNCE_FULL;
  return DEBOUNCE;
}

void Monitor::setMode(Mode m) {
  _mode = m;
  _cand = State::Checking;
  _candCount = 0;
  _reason = Reason::None;
  if (m == Mode::No) _state = State::Disabled;
  else if (m == Mode::Yes) _state = _n ? State::Present : State::Checking;
  else _state = State::Checking;   // Auto: neu entscheiden (Fenster bleibt erhalten)
}

void Monitor::add(uint16_t mv) {
  _last = mv;
  _buf[_pos] = mv;
  _pos = (_pos + 1) % WINDOW;
  if (_n < WINDOW) _n++;

  if (_mode == Mode::No) { _state = State::Disabled; return; }
  if (_mode == Mode::Yes) { _state = State::Present; _reason = Reason::None; return; }

  if (_n < MIN_SAMPLES) return;

  State s;
  Reason r;
  evaluate(s, r);
  if (_state == State::Checking) {
    // Hoch und ruhig: erst mit vollem Fenster entscheiden, sonst stünde kurz
    // "vorhanden" und gleich danach "kein AKKU oder voll" im Log.
    if (s == State::Present && _n < WINDOW && avgMv() >= FULL_MV && spreadMv() <= FLAT_MV) return;
    _state = s;   // erste Entscheidung sofort
    _reason = r;
    _cand = s;
    _candCount = 0;
    return;
  }
  if (s == _state) {
    _reason = r;          // Begründung darf sich innerhalb "kein AKKU" ändern
    _candCount = 0;
    return;
  }
  if (s != _cand) {
    _cand = s;
    _candCount = 0;
  }
  _candReason = r;
  if (++_candCount >= debounceFor(_cand, _candReason)) {
    _state = _cand;
    _reason = _candReason;
    _candCount = 0;
  }
}

const char* stateText(State s) {
  switch (s) {
    case State::Present: return "AKKU vorhanden";
    case State::Absent: return "kein AKKU";
    case State::FullOrNone: return "kein AKKU oder voll geladen";
    case State::Disabled: return "kein AKKU (Einstellung)";
    default: return "wird gepr\xC3\xBC" "ft";   // ü (UTF-8)
  }
}

const char* stateKey(State s) {
  switch (s) {
    case State::Present: return "present";
    case State::Absent: return "absent";
    case State::FullOrNone: return "full_or_none";
    case State::Disabled: return "off";
    default: return "checking";
  }
}

const char* reasonText(Reason r) {
  switch (r) {
    case Reason::TooLow: return "Spannung zu niedrig";
    case Reason::TooHigh: return "Spannung zu hoch (nur Ladeausgang)";
    case Reason::Unstable: return "Spannung schwankt (Lader ohne Akku)";
    default: return "";
  }
}

const char* modeKey(Mode m) {
  switch (m) {
    case Mode::Yes: return "yes";
    case Mode::No: return "no";
    default: return "auto";
  }
}

bool modeFromKey(const char* k, Mode& out) {
  if (!k) return false;
  if (!strcmp(k, "auto")) { out = Mode::Auto; return true; }
  if (!strcmp(k, "yes")) { out = Mode::Yes; return true; }
  if (!strcmp(k, "no")) { out = Mode::No; return true; }
  return false;
}

const char* modeText(Mode m) {
  switch (m) {
    case Mode::Yes: return "ja";
    case Mode::No: return "nein";
    default: return "automatisch";
  }
}

}  // namespace batt
