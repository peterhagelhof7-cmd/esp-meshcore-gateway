#ifndef GATEWAY_LITE
#include "PathLog.h"

#include <SPIFFS.h>
#include <esp_heap_caps.h>

using namespace path_book;

namespace {

const char* FILE_NODES = "/gwnodes.bin";
const char* FILE_TMP = "/gwnodes.tmp";
const uint32_t FILE_MAGIC = 0x314E5747;              // "GWN1", bei neuem Aufbau von Node ändern
const uint32_t FIRST_SAVE_MS = 10UL * 60UL * 1000UL;
const uint32_t SAVE_INTERVAL_MS = 60UL * 60UL * 1000UL;   // Flash schonen

Book s_book;
Nodes s_nodes;
Node* s_nodeMem = nullptr;
SemaphoreHandle_t s_lock = nullptr;
volatile bool s_dirty = false;
volatile uint32_t s_nextSave = FIRST_SAVE_MS;

struct Guard {
  Guard() { xSemaphoreTake(s_lock, portMAX_DELAY); }
  ~Guard() { xSemaphoreGive(s_lock); }
};

}  // namespace

void path_log::begin() {
  // Bewusst ohne Ausweichen auf internes RAM: fehlt der PSRAM, gibt es keine Pfade.
  Entry* e = (Entry*)heap_caps_calloc(MAX_MESSAGES, sizeof(Entry), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  Entry* p = (Entry*)heap_caps_calloc(MAX_PENDING, sizeof(Entry), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  Node* n = (Node*)heap_caps_calloc(MAX_NODES, sizeof(Node), MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  SemaphoreHandle_t l = xSemaphoreCreateMutex();
  if (!e || !p || !n || !l) {
    heap_caps_free(e); heap_caps_free(p); heap_caps_free(n);
    if (l) vSemaphoreDelete(l);
    Serial.println("[PFAD] kein PSRAM, Paketpfade aus");
    return;
  }
  s_book.init(e, MAX_MESSAGES, p);
  s_nodes.init(n, MAX_NODES);
  s_nodeMem = n;
  s_lock = l;
}

void path_log::loadNodes() {
  if (!s_lock || !SPIFFS.exists(FILE_NODES)) return;
  File f = SPIFFS.open(FILE_NODES, FILE_READ);
  if (!f) return;
  const size_t bytes = MAX_NODES * sizeof(Node);
  uint32_t magic = 0;
  Guard g;
  bool ok = f.size() == sizeof(magic) + bytes && f.read((uint8_t*)&magic, sizeof(magic)) == sizeof(magic) &&
            magic == FILE_MAGIC && f.read((uint8_t*)s_nodeMem, bytes) == bytes;
  if (!ok) memset(s_nodeMem, 0, bytes);
  for (size_t i = 0; i < MAX_NODES; i++) s_nodeMem[i].name[NAME_LEN - 1] = 0;
  f.close();
}

void path_log::loop() {
  if (!s_lock || !s_dirty || (int32_t)(millis() - s_nextSave) < 0) return;
  s_nextSave = millis() + SAVE_INTERVAL_MS;
  // Kopie schreiben: Der Web-Task kann inzwischen importieren, und die Sperre
  // soll nicht für die Dauer des Flash-Zugriffs gehalten werden.
  const size_t bytes = MAX_NODES * sizeof(Node);
  Node* copy = (Node*)heap_caps_malloc(bytes, MALLOC_CAP_SPIRAM | MALLOC_CAP_8BIT);
  if (!copy) return;
  { Guard g; memcpy(copy, s_nodeMem, bytes); s_dirty = false; }
  bool ok = false;
  File f = SPIFFS.open(FILE_TMP, FILE_WRITE);
  if (f) {
    ok = f.write((const uint8_t*)&FILE_MAGIC, sizeof(FILE_MAGIC)) == sizeof(FILE_MAGIC) &&
         f.write((const uint8_t*)copy, bytes) == bytes;
    f.close();
  }
  heap_caps_free(copy);
  if (ok) {
    SPIFFS.remove(FILE_NODES);
    ok = SPIFFS.rename(FILE_TMP, FILE_NODES);
  } else {
    SPIFFS.remove(FILE_TMP);
  }
  if (!ok) s_dirty = true;   // beim nächsten Mal erneut
}

void path_log::heard(const uint8_t* hash, uint8_t pathLen, const uint8_t* path, float snr, int rssi) {
  if (!s_lock) return;
  Guard g;
  s_book.heard(hash, pathLen, path, (int8_t)(snr * 4), (int16_t)rssi, millis());
}

void path_log::link(uint32_t seq, const uint8_t* hash, bool own) {
  if (!s_lock) return;
  Guard g;
  s_book.link(seq, hash, own, millis());
}

void path_log::onAdvert(const uint8_t* pub, uint8_t type, const char* name, bool hasLoc, int32_t lat, int32_t lon,
                        uint32_t now) {
  if (!s_lock) return;
  Guard g;
  if (s_nodes.update(pub, type, name, hasLoc, lat, lon, now)) s_dirty = true;
}

bool path_log::importNodes(const String& lines, int& added, int& kept, int& bad) {
  added = kept = bad = 0;
  if (!s_lock) return false;
  const char* p = lines.c_str();
  while (*p) {
    const char* e = strchr(p, '\n');
    size_t n = e ? (size_t)(e - p) : strlen(p);
    char line[128];
    Node x;
    if (n && !(n == 1 && *p == '\r')) {
      size_t c = n < sizeof(line) - 1 ? n : sizeof(line) - 1;
      memcpy(line, p, c);
      line[c] = 0;
      if (!parseNodeLine(line, x)) bad++;
      else {
        Guard g;
        if (s_nodes.import(x.key, x.type, x.name, x.hasLoc, x.lat, x.lon)) added++; else kept++;
      }
    }
    p += n + (e ? 1 : 0);
  }
  if (added) {
    s_nextSave = millis() + 3000;   // Import gleich sichern
    s_dirty = true;
  }
  return true;
}

void path_log::exportNodes(Print& out) {
  if (!s_lock) return;
  for (size_t i = 0; i < MAX_NODES; i++) {
    Node x;
    { Guard g; x = s_nodeMem[i]; }
    if (!x.type) continue;
    for (size_t b = 0; b < KEY_LEN; b++) out.printf("%02x", x.key[b]);
    out.printf(";%u;", x.type);
    if (x.hasLoc) out.printf("%.6f;%.6f;", x.lat / 1e6, x.lon / 1e6); else out.print(";;");
    for (const char* c = x.name; *c; c++) out.write((*c == '\n' || *c == '\r') ? ' ' : *c);
    out.write('\n');
  }
}

bool path_log::get(uint32_t seq, Entry& out) {
  if (!s_lock) return false;
  Guard g;
  const Entry* e = s_book.find(seq);
  if (e) out = *e;
  return e != nullptr;
}

int path_log::match(const uint8_t* hash, int size, Node* out, int max) {
  if (!s_lock) return 0;
  const Node* hit[8];
  if (max > 8) max = 8;
  Guard g;
  int n = s_nodes.match(hash, size, hit, max);
  for (int i = 0; i < n && i < max; i++) out[i] = *hit[i];
  return n;
}
#endif
