#pragma once

#include <stddef.h>
#include <stdint.h>

// Pfade der Kanalnachrichten und Verzeichnis gehörter Repeater (E53).
// Ohne Arduino-Abhängigkeit, auf dem PC testbar (test/host/path_book_test.cpp).
// Nicht thread-sicher, den Schutz übernimmt PathLog.
//
// Jeder Repeater hängt beim Fluten die ersten 1-3 Byte seines öffentlichen
// Schlüssels an den Pfad an. Der erste Eintrag ist also der Repeater nach dem
// Absender, der letzte der, den wir direkt gehört haben. Dieselbe Nachricht
// kommt meist mehrfach an; jeder Empfang ist ein eigener Weg.
namespace path_book {

static const size_t HASH_LEN = 8;     // = MAX_HASH_SIZE (MeshCore)
static const size_t PATH_BYTES = 64;  // = MAX_PATH_SIZE (MeshCore)
static const int MAX_RX = 4;          // gespeicherte Wege je Nachricht
static const int MAX_PENDING = 16;    // Pakete, die (noch) zu keiner Nachricht gehören
static const int LOOKBACK = 16;       // so viele letzte Nachrichten nehmen weitere Wege an

struct Rx {
  uint32_t dtMs;               // Abstand zum ersten Empfang (eigene: zum Senden)
  int16_t rssi;
  int8_t snr4;                 // SNR * 4
  uint8_t pathLen;             // wie Packet::path_len: Bits 6-7 = Kennungslänge - 1, Bits 0-5 = Hops
  uint8_t path[PATH_BYTES];
};

struct Entry {
  uint32_t seq;                // Sequenz in channel_log, 0 = leer
  uint32_t firstMs;
  uint8_t hash[HASH_LEN];
  uint16_t total;              // alle Empfänge, auch über MAX_RX hinaus
  uint8_t n;                   // gültige Einträge in rx
  bool own;                    // selbst gesendet: Wege = Echos der Repeater
  Rx rx[MAX_RX];
};

inline int hopCount(uint8_t pathLen) { return pathLen & 63; }
inline int hopSize(uint8_t pathLen) { return (pathLen >> 6) + 1; }

class Book {
public:
  // entries: genullter Speicher für cap Nachrichten, pending: MAX_PENDING Einträge
  void init(Entry* entries, size_t cap, Entry* pending) { _e = entries; _cap = cap; _p = pending; _next = 0; _pNext = 0; }

  // Jeder Empfang eines gefluteten Kanalpakets, auch Wiederholungen und Pakete
  // fremder Kanäle (die bleiben in pending und werden überschrieben).
  void heard(const uint8_t* hash, uint8_t pathLen, const uint8_t* path, int8_t snr4, int16_t rssi, uint32_t nowMs);
  // Paket gehört zur Nachricht seq in channel_log.
  void link(uint32_t seq, const uint8_t* hash, bool own, uint32_t nowMs);
  const Entry* find(uint32_t seq) const;

private:
  Entry* _e = nullptr;
  size_t _cap = 0;
  size_t _next = 0;            // nächster Schreibplatz
  Entry* _p = nullptr;
  size_t _pNext = 0;
};

// --- Verzeichnis gehörter Repeater/Rooms ---

static const size_t KEY_LEN = 6;
static const size_t NAME_LEN = 32;

struct Node {
  uint8_t key[KEY_LEN];        // Anfang des öffentlichen Schlüssels
  uint8_t type;                // ADV_TYPE_*, 0 = leer
  uint8_t hasLoc;
  int32_t lat;                 // Grad * 1E6
  int32_t lon;
  uint32_t heard;              // Uhrzeit des letzten Adverts, 0 = importiert, nie selbst gehört
  char name[NAME_LEN];
};

class Nodes {
public:
  void init(Node* nodes, size_t cap) { _n = nodes; _cap = cap; }
  // true = neu oder Name/Position geändert (lohnt das Speichern). Ist alles
  // voll, wird der am längsten nicht gehörte Eintrag ersetzt.
  bool update(const uint8_t* pub, uint8_t type, const char* name, bool hasLoc, int32_t lat, int32_t lon, uint32_t now);
  // Eintrag aus einer Liste übernehmen. Selbst gehörte Adverts haben Vorrang
  // und werden nie verdrängt. false = nicht übernommen.
  bool import(const uint8_t* key, uint8_t type, const char* name, bool hasLoc, int32_t lat, int32_t lon);
  // Alle Einträge, deren Schlüssel mit der Kennung beginnt. Rückgabe = Anzahl
  // der Treffer insgesamt, höchstens max davon stehen in out.
  int match(const uint8_t* hash, int size, const Node** out, int max) const;

private:
  Node* _n = nullptr;
  size_t _cap = 0;
};

// Zeile "<12 Hex>;<Typ>;<Breite>;<Länge>;<Name>" (Breite/Länge leer = keine
// Position). false = ungültig.
bool parseNodeLine(const char* line, Node& out);

}  // namespace path_book
