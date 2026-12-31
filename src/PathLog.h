#pragma once

#include <Arduino.h>
#include "PathBook.h"

// Paketpfade für die Weboberfläche (E53): thread-sichere Hülle um PathBook,
// Speicher im PSRAM. Schreiber ist der loopTask, Leser der Web-Task.
// In der Lite-Variante (kein PSRAM) nicht enthalten.
namespace path_log {
  static const size_t MAX_MESSAGES = 500;   // wie channel_log
  static const size_t MAX_NODES = 256;

  void begin();        // Speicher holen, früh in setup()
  void loadNodes();    // nach SPIFFS.begin()
  void loop();         // nur loopTask: Verzeichnis bei Änderungen sichern

  void heard(const uint8_t* hash, uint8_t pathLen, const uint8_t* path, float snr, int rssi);
  void link(uint32_t seq, const uint8_t* hash, bool own);
  void onAdvert(const uint8_t* pub, uint8_t type, const char* name, bool hasLoc, int32_t lat, int32_t lon, uint32_t now);

  // Web-Task: Verzeichnis als Zeilen (Format siehe path_book::parseNodeLine)
  // übernehmen bzw. ausgeben. added = übernommen, kept = schon selbst gehört
  // oder kein Platz, bad = ungültige Zeilen. false = kein PSRAM.
  bool importNodes(const String& lines, int& added, int& kept, int& bad);
  void exportNodes(Print& out);

  // Kopien für den Web-Task
  bool get(uint32_t seq, path_book::Entry& out);
  int match(const uint8_t* hash, int size, path_book::Node* out, int max);
}
