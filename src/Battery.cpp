#include "Battery.h"

#include <Preferences.h>

#include "EventLog.h"

static const char* NVS_NS = "gw";
static const char* NVS_KEY = "bat_mode";
// Zustandswechsel höchstens so oft ins Ereignis-Log (E48); ein in der
// Zwischenzeit erreichter Zustand wird danach nachgetragen.
static const uint32_t LOG_GAP_MS = 10UL * 60UL * 1000UL;

static batt::Monitor s_mon;
static battery::Info s_info = {batt::State::Checking, batt::Reason::None, batt::Mode::Auto, 0, 0, 0, -1};
static portMUX_TYPE s_mux = portMUX_INITIALIZER_UNLOCKED;
static volatile int s_pendingMode = -1;    // vom Web-Task gesetzt, im loopTask übernommen
static batt::State s_logged = batt::State::Checking;   // zuletzt ins Log geschriebener Zustand
static uint32_t s_lastLogMs = 0;
static bool s_everLogged = false;
static uint16_t s_suppressed = 0;

static void logState(const battery::Info& n) {
  char extra[40] = "";
  if (s_suppressed) snprintf(extra, sizeof(extra), " [%u Wechsel dazwischen]", (unsigned)s_suppressed);
  switch (n.state) {
    case batt::State::Present:
      event_log::addf("SYS", "AKKU vorhanden (%.2f V, ca. %d %%)%s", n.mv / 1000.0f, n.percent, extra);
      break;
    case batt::State::Absent:
      event_log::addf("SYS", "kein AKKU (%s, %.2f V)%s", batt::reasonText(n.reason), n.mv / 1000.0f, extra);
      break;
    case batt::State::FullOrNone:
      event_log::addf("SYS", "kein AKKU oder voll geladen (%.2f V, ruhig)%s", n.mv / 1000.0f, extra);
      break;
    default:
      return;
  }
  s_logged = n.state;
  s_lastLogMs = millis();
  s_everLogged = true;
  s_suppressed = 0;
}

void battery::begin() {
  Preferences p;
  uint8_t m = 0;
  if (p.begin(NVS_NS, true)) {
    m = p.getUChar(NVS_KEY, 0);
    p.end();
  }
  if (m > 2) m = 0;
  s_mon.setMode((batt::Mode)m);
  portENTER_CRITICAL(&s_mux);
  s_info.mode = (batt::Mode)m;
  s_info.state = s_mon.state();
  portEXIT_CRITICAL(&s_mux);
}

void battery::setMode(batt::Mode m) {
  Preferences p;
  if (p.begin(NVS_NS, false)) {
    p.putUChar(NVS_KEY, (uint8_t)m);
    p.end();
  }
  s_pendingMode = (int)m;
}

void battery::sample(uint16_t mv) {
  int pm = s_pendingMode;
  if (pm >= 0) {
    s_pendingMode = -1;
    s_mon.setMode((batt::Mode)pm);
    event_log::addf("SYS", "Einstellung Akku verbaut: %s", batt::modeText((batt::Mode)pm));
    s_logged = batt::State::Checking;   // neuen Zustand sofort melden
    s_everLogged = false;
    s_suppressed = 0;
  }
  batt::State before = s_mon.state();
  s_mon.add(mv);

  Info n;
  n.state = s_mon.state();
  n.reason = s_mon.reason();
  n.mode = s_mon.mode();
  n.mv = s_mon.avgMv();
  n.lastMv = s_mon.lastMv();
  n.spreadMv = s_mon.spreadMv();
  n.percent = n.state == batt::State::Present ? (int8_t)batt::percentFromMv(n.mv) : -1;

  portENTER_CRITICAL(&s_mux);
  s_info = n;
  portEXIT_CRITICAL(&s_mux);

  if (n.mode != batt::Mode::Auto) return;   // feste Einstellung: nichts zu melden
  bool gapOver = !s_everLogged || (uint32_t)(millis() - s_lastLogMs) >= LOG_GAP_MS;
  if (n.state != before && s_everLogged && !gapOver) s_suppressed++;
  if (n.state != s_logged && gapOver) logState(n);
}

battery::Info battery::get() {
  portENTER_CRITICAL(&s_mux);
  Info c = s_info;
  portEXIT_CRITICAL(&s_mux);
  return c;
}
