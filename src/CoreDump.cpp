#include "CoreDump.h"

#include <Preferences.h>
#include <esp_core_dump.h>
#include <esp_flash.h>

#include "EventLog.h"

namespace {

// Wird nur in begin() (vor dem Webserver) und in erase() (Web-Task) geändert;
// alle Web-Handler laufen im selben AsyncTCP-Task, also kein Wettlauf.
coredump::Info g_info;
size_t g_addr = 0;   // Flash-Adresse des Abzugs

// Kennung eines Abzugs, damit derselbe Absturz nicht bei jedem Start erneut im
// Log landet (NVS "gw"/"cd_key").
uint32_t keyOf(const esp_core_dump_summary_t& s, size_t size) {
  uint32_t k = 2166136261u;   // FNV-1a
  auto mix = [&k](uint32_t v) {
    for (int i = 0; i < 4; i++) { k ^= (v >> (8 * i)) & 0xFF; k *= 16777619u; }
  };
  mix(s.exc_pc);
  mix((uint32_t)size);
  mix(s.ex_info.exc_cause);
  mix(s.ex_info.exc_vaddr);
  for (uint32_t i = 0; i < s.exc_bt_info.depth && i < 16; i++) mix(s.exc_bt_info.bt[i]);
  return k;
}

}  // namespace

void coredump::begin() {
  size_t addr = 0, size = 0;
  if (esp_core_dump_image_check() != ESP_OK || esp_core_dump_image_get(&addr, &size) != ESP_OK || size == 0) {
    return;   // kein (gültiger) Abzug
  }

  esp_core_dump_summary_t* s = (esp_core_dump_summary_t*)calloc(1, sizeof(esp_core_dump_summary_t));
  Info n;
  n.present = true;
  n.size = size;
  if (s && esp_core_dump_get_summary(s) == ESP_OK) {
    s->exc_task[sizeof(s->exc_task) - 1] = 0;
    n.task = s->exc_task;
    n.pc = s->exc_pc;
    n.cause = s->ex_info.exc_cause;
    n.vaddr = s->ex_info.exc_vaddr;
    n.btCorrupted = s->exc_bt_info.corrupted;
    char hex[12];
    for (uint32_t i = 0; i < s->exc_bt_info.depth && i < 16; i++) {
      snprintf(hex, sizeof(hex), "%s0x%08lx", i ? " " : "", (unsigned long)s->exc_bt_info.bt[i]);
      n.backtrace += hex;
    }
    char sha[17];
    memcpy(sha, s->app_elf_sha256, 16);
    sha[16] = 0;
    n.elfSha = sha;
  }
  uint32_t key = s ? keyOf(*s, size) : (uint32_t)size;
  free(s);

  Preferences p;
  uint32_t known = 0;
  if (p.begin("gw", false)) {
    known = p.getULong("cd_key", 0);
    if (known != key) p.putULong("cd_key", key);
    p.end();
  }
  if (known != key) {
    event_log::addf("CRASH", "Speicherabzug vom letzten Absturz gefunden (%u Byte): Task %s, PC 0x%08lx, "
                    "Ursache %lu, Adresse 0x%08lx, ELF %s",
                    (unsigned)size, n.task.c_str(), (unsigned long)n.pc, (unsigned long)n.cause,
                    (unsigned long)n.vaddr, n.elfSha.c_str());
    event_log::addf("CRASH", "Aufrufkette%s: %s", n.btCorrupted ? " (beschädigt)" : "",
                    n.backtrace.length() ? n.backtrace.c_str() : "-");
  }

  g_addr = addr;
  g_info = n;
}

coredump::Info coredump::info() {
  return g_info;
}

size_t coredump::read(size_t offset, uint8_t* out, size_t maxLen) {
  if (!g_info.present || offset >= g_info.size) return 0;
  size_t n = std::min(maxLen, (size_t)g_info.size - offset);
  if (esp_flash_read(nullptr, out, g_addr + offset, n) != ESP_OK) return 0;
  return n;
}

bool coredump::erase() {
  if (esp_core_dump_image_erase() != ESP_OK) return false;
  g_info = Info();
  event_log::add("CRASH", "Speicherabzug gelöscht");
  return true;
}
