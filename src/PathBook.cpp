#include "PathBook.h"

#include <stdlib.h>
#include <string.h>

namespace path_book {

static void addRx(Entry& e, uint8_t pathLen, const uint8_t* path, int8_t snr4, int16_t rssi, uint32_t nowMs) {
  if (e.total < 0xFFFF) e.total++;
  if (e.n >= MAX_RX) return;
  size_t bytes = (size_t)hopCount(pathLen) * hopSize(pathLen);
  if (bytes > PATH_BYTES) return;
  Rx& r = e.rx[e.n++];
  r.dtMs = nowMs - e.firstMs;
  r.rssi = rssi;
  r.snr4 = snr4;
  r.pathLen = pathLen;
  memset(r.path, 0, sizeof(r.path));
  memcpy(r.path, path, bytes);
}

void Book::heard(const uint8_t* hash, uint8_t pathLen, const uint8_t* path, int8_t snr4, int16_t rssi, uint32_t nowMs) {
  if (!_e || !_p) return;
  size_t back = _cap < (size_t)LOOKBACK ? _cap : (size_t)LOOKBACK;
  for (size_t i = 1; i <= back; i++) {
    Entry& e = _e[(_next + _cap - i) % _cap];
    if (e.seq && memcmp(e.hash, hash, HASH_LEN) == 0) { addRx(e, pathLen, path, snr4, rssi, nowMs); return; }
  }
  for (int i = 0; i < MAX_PENDING; i++) {
    if (_p[i].total && memcmp(_p[i].hash, hash, HASH_LEN) == 0) { addRx(_p[i], pathLen, path, snr4, rssi, nowMs); return; }
  }
  Entry& p = _p[_pNext];
  _pNext = (_pNext + 1) % MAX_PENDING;
  memset(&p, 0, sizeof(p));
  memcpy(p.hash, hash, HASH_LEN);
  p.firstMs = nowMs;
  addRx(p, pathLen, path, snr4, rssi, nowMs);
}

void Book::link(uint32_t seq, const uint8_t* hash, bool own, uint32_t nowMs) {
  if (!_e || !_p || !seq) return;
  Entry& e = _e[_next];
  _next = (_next + 1) % _cap;
  memset(&e, 0, sizeof(e));
  memcpy(e.hash, hash, HASH_LEN);
  e.firstMs = nowMs;
  // MeshCore verarbeitet Floods verzögert (rx.delay): Bis hierher können schon
  // mehrere Empfänge aufgelaufen sein.
  for (int i = 0; i < MAX_PENDING; i++) {
    if (_p[i].total && memcmp(_p[i].hash, hash, HASH_LEN) == 0) {
      e = _p[i];
      _p[i].total = 0;
      break;
    }
  }
  e.seq = seq;
  e.own = own;
}

const Entry* Book::find(uint32_t seq) const {
  if (!_e || !seq) return nullptr;
  for (size_t i = 0; i < _cap; i++) if (_e[i].seq == seq) return &_e[i];
  return nullptr;
}

bool Nodes::update(const uint8_t* pub, uint8_t type, const char* name, bool hasLoc, int32_t lat, int32_t lon, uint32_t now) {
  if (!_n || !type) return false;
  Node* slot = nullptr;
  Node* oldest = &_n[0];
  for (size_t i = 0; i < _cap; i++) {
    Node& x = _n[i];
    if (!x.type) { if (!slot) slot = &x; continue; }
    if (memcmp(x.key, pub, KEY_LEN) == 0) { slot = &x; break; }
    if (x.heard < oldest->heard) oldest = &x;
  }
  if (!slot) slot = oldest;

  Node nw;
  memset(&nw, 0, sizeof(nw));
  memcpy(nw.key, pub, KEY_LEN);
  nw.type = type;
  nw.hasLoc = hasLoc ? 1 : 0;
  nw.lat = hasLoc ? lat : 0;
  nw.lon = hasLoc ? lon : 0;
  if (name) strncpy(nw.name, name, NAME_LEN - 1);
  nw.heard = slot->heard;
  bool changed = memcmp(&nw, slot, sizeof(nw)) != 0;
  *slot = nw;
  slot->heard = now;
  return changed;
}

bool Nodes::import(const uint8_t* key, uint8_t type, const char* name, bool hasLoc, int32_t lat, int32_t lon) {
  if (!_n || !type) return false;
  bool room = false;
  for (size_t i = 0; i < _cap; i++) {
    if (!_n[i].type || !_n[i].heard) room = true;   // frei oder nur importiert
    if (_n[i].type && memcmp(_n[i].key, key, KEY_LEN) == 0) {
      if (_n[i].heard) return false;
      room = true;
      break;
    }
  }
  if (!room) return false;
  update(key, type, name, hasLoc, lat, lon, 0);
  return true;
}

static int hexVal(char c) {
  if (c >= '0' && c <= '9') return c - '0';
  if (c >= 'a' && c <= 'f') return c - 'a' + 10;
  if (c >= 'A' && c <= 'F') return c - 'A' + 10;
  return -1;
}

bool parseNodeLine(const char* line, Node& out) {
  memset(&out, 0, sizeof(out));
  const char* p = line;
  for (size_t i = 0; i < KEY_LEN; i++, p += 2) {
    int a = hexVal(p[0]);
    int b = a < 0 ? -1 : hexVal(p[1]);
    if (b < 0) return false;
    out.key[i] = (uint8_t)(a << 4 | b);
  }
  if (*p++ != ';') return false;
  char* end;
  long type = strtol(p, &end, 10);
  if (end == p || *end != ';' || type < 2 || type > 3) return false;   // nur Repeater und Room
  out.type = (uint8_t)type;
  double v[2] = {0, 0};
  bool have[2];
  p = end + 1;
  for (int i = 0; i < 2; i++) {
    v[i] = strtod(p, &end);
    have[i] = end != p;
    if (*end != ';') return false;
    p = end + 1;
  }
  if (have[0] != have[1]) return false;
  if (have[0]) {
    if (!(v[0] >= -90 && v[0] <= 90 && v[1] >= -180 && v[1] <= 180)) return false;
    out.hasLoc = 1;
    out.lat = (int32_t)(v[0] * 1E6 + (v[0] < 0 ? -0.5 : 0.5));
    out.lon = (int32_t)(v[1] * 1E6 + (v[1] < 0 ? -0.5 : 0.5));
  }
  size_t n = 0;
  while (p[n] && p[n] != '\r' && p[n] != '\n' && n < NAME_LEN - 1) n++;
  if (p[n] && ((uint8_t)p[n] & 0xC0) == 0x80) while (n && ((uint8_t)p[n] & 0xC0) == 0x80) n--;   // UTF-8 nicht zerschneiden
  memcpy(out.name, p, n);
  return true;
}

int Nodes::match(const uint8_t* hash, int size, const Node** out, int max) const {
  if (!_n || size < 1 || size > (int)KEY_LEN) return 0;
  int n = 0;
  for (size_t i = 0; i < _cap; i++) {
    if (!_n[i].type || memcmp(_n[i].key, hash, size) != 0) continue;
    if (n < max) out[n] = &_n[i];
    n++;
  }
  return n;
}

}  // namespace path_book
