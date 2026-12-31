// Paketpfade + Repeater-Verzeichnis (E53)
#include "PathBook.h"

#include <stdio.h>
#include <string.h>
#include <vector>

using namespace path_book;

static int fails = 0;
static void check(const char* name, bool ok) {
  printf("%s %s\n", ok ? "PASS" : "FAIL", name);
  if (!ok) fails++;
}

int main() {
  std::vector<Entry> e(5), p(MAX_PENDING);
  memset(&e[0], 0, e.size() * sizeof(Entry));
  memset(&p[0], 0, p.size() * sizeof(Entry));
  Book b;
  b.init(&e[0], e.size(), &p[0]);

  const uint8_t h1[8] = {1}, h2[8] = {2}, h3[8] = {3};
  const uint8_t path[64] = {0xA1, 0xB2, 0xC3, 0xD4, 0xE5, 0xF6};
  const uint8_t len2x3 = (2 << 6) | 2;   // 2 Hops zu 3 Byte

  check("Kennungslänge/Hops", hopSize(len2x3) == 3 && hopCount(len2x3) == 2 && hopSize(5) == 1 && hopCount(5) == 5);

  b.heard(h1, len2x3, path, 26, -90, 1000);
  b.heard(h1, 1, path, -8, -110, 1400);          // zweiter Weg vor der Zuordnung
  b.link(10, h1, false, 1500);
  b.heard(h1, 0, path, 40, -60, 1900);           // dritter danach
  const Entry* x = b.find(10);
  check("Wege vor und nach der Zuordnung", x && x->n == 3 && x->total == 3 && !x->own);
  check("Abstände zum ersten Empfang", x && x->rx[0].dtMs == 0 && x->rx[1].dtMs == 400 && x->rx[2].dtMs == 900);
  check("Pfadbytes, Rest genullt", x && memcmp(x->rx[0].path, path, 6) == 0 && x->rx[0].path[6] == 0 &&
                                       x->rx[1].path[0] == 0xA1 && x->rx[1].path[1] == 0);
  b.heard(h1, 0, path, 0, 0, 2000);
  b.heard(h1, 0, path, 0, 0, 2100);
  check("Mehr als MAX_RX: nur gezählt", b.find(10)->n == MAX_RX && b.find(10)->total == 5);

  b.link(11, h2, true, 5000);                    // selbst gesendet, noch kein Echo
  check("Eigene ohne Echo", b.find(11) && b.find(11)->own && b.find(11)->n == 0);
  b.heard(h2, 1, path, 12, -80, 5700);
  check("Eigene: Echo mit Laufzeit", b.find(11)->n == 1 && b.find(11)->rx[0].dtMs == 700);

  b.heard(h3, (3 << 6) | 63, path, 0, 0, 6000);  // 252 Byte, ungültig
  b.link(12, h3, false, 6000);
  check("Zu langer Pfad: nicht gespeichert", b.find(12) && b.find(12)->n == 0 && b.find(12)->total == 1);

  for (uint32_t s = 13; s < 17; s++) { uint8_t h[8] = {(uint8_t)s, 9}; b.link(s, h, false, 7000); }
  check("Ring: Älteste überschrieben", !b.find(10) && !b.find(11) && b.find(12) && b.find(16));
  check("Unbekannte Sequenz", !b.find(0) && !b.find(99));

  for (int i = 0; i < MAX_PENDING + 3; i++) { uint8_t h[8] = {(uint8_t)i, 7}; b.heard(h, 0, path, 0, 0, 8000); }
  uint8_t old[8] = {0, 7}, young[8] = {MAX_PENDING + 2, 7};
  b.link(20, old, false, 8100); b.link(21, young, false, 8100);
  check("Fremde Pakete verdrängen sich", b.find(20)->n == 0 && b.find(21)->n == 1);

  std::vector<Node> nm(3);
  memset(&nm[0], 0, nm.size() * sizeof(Node));
  Nodes n;
  n.init(&nm[0], nm.size());
  const uint8_t k1[32] = {0xA1, 0xB2, 0xC3, 1}, k2[32] = {0xA1, 0xFF, 0xC3, 2}, k3[32] = {0x55}, k4[32] = {0x66};
  check("Neu = geändert", n.update(k1, 2, "Eins", true, 50000000, 9000000, 100));
  check("Gleich = nicht geändert", !n.update(k1, 2, "Eins", true, 50000000, 9000000, 200));
  check("Umbenannt = geändert", n.update(k1, 2, "Eins neu", true, 50000000, 9000000, 300));
  check("Verschoben = geändert", n.update(k1, 2, "Eins neu", true, 50000001, 9000000, 300));
  n.update(k2, 2, "Zwei", false, 5, 5, 150);
  const Node* o[4];
  check("1 Byte: mehrdeutig", n.match(k1, 1, o, 4) == 2);
  check("2 Byte: eindeutig", n.match(k1, 2, o, 4) == 1 && !strcmp(o[0]->name, "Eins neu"));
  check("max begrenzt nur die Ausgabe", n.match(k1, 1, o, 1) == 2);
  check("Ohne Position: 0/0", n.match(k2, 3, o, 4) == 1 && !o[0]->hasLoc && o[0]->lat == 0);
  check("Unbekannt", n.match(k4, 3, o, 4) == 0);
  n.update(k3, 3, "Drei", false, 0, 0, 400);
  n.update(k4, 2, "Vier", false, 0, 0, 500);
  check("Voll: am längsten nicht gehört fliegt raus", n.match(k2, 3, o, 4) == 0 && n.match(k1, 3, o, 4) == 1 && n.match(k4, 1, o, 4) == 1);
  n.update(k3, 3, "0123456789012345678901234567890123456789", false, 0, 0, 600);
  n.match(k3, 1, o, 4);
  check("Langer Name gekürzt", strlen(o[0]->name) == NAME_LEN - 1);

  // Import
  {
  Node x;
  check("Zeile mit Position", parseNodeLine("a1b2c3040506;2;52.5123;-13.38;Solar;Hof\r", x) && x.key[0] == 0xA1 && x.key[5] == 6 &&
                                  x.type == 2 && x.hasLoc && x.lat == 52512300 && x.lon == -13380000 && !strcmp(x.name, "Solar;Hof"));
  check("Zeile ohne Position", parseNodeLine("a1b2c3040506;3;;;Raum", x) && !x.hasLoc && !strcmp(x.name, "Raum"));
  const char* bad[] = {"", "a1b2", "a1b2c304050g;2;1;1;x", "a1b2c3040506;1;1;1;x", "a1b2c3040506;2;91;1;x", "a1b2c3040506;2;1;;x",
                       "a1b2c3040506;2;1", "a1b2c3040506;2;nan;1;x", "a1b2c3040506"};
  bool all = true;
  for (const char* l : bad) if (parseNodeLine(l, x)) { all = false; printf("  angenommen: %s\n", l); }
  check("Ungültige Zeilen abgelehnt", all);
  check("Umlaut am Ende nicht zerschnitten", parseNodeLine("a1b2c3040506;2;;;123456789012345678901234567890\xC3\xA4", x) && strlen(x.name) == 30);
  memset(&nm[0], 0, nm.size() * sizeof(Node));
  n.update(k1, 2, "Gehört", false, 0, 0, 100);
  check("Import: Gehörtes hat Vorrang", !n.import(k1, 2, "Liste", true, 1, 1) && n.match(k1, 3, o, 4) == 1 && !strcmp(o[0]->name, "Gehört"));
  check("Import: neu, heard 0", n.import(k2, 2, "Liste", true, 1, 1) && n.match(k2, 3, o, 4) == 1 && o[0]->heard == 0);
  check("Import: importierten erneuern", n.import(k2, 2, "Liste 2", true, 2, 2) && n.match(k2, 3, o, 4) == 1 && !strcmp(o[0]->name, "Liste 2"));
  n.update(k3, 2, "Drei", false, 0, 0, 200);
  n.update(k4, 2, "Vier", false, 0, 0, 300);
  check("Voll: importierter fliegt zuerst raus", n.match(k2, 3, o, 4) == 0 && n.match(k1, 3, o, 4) == 1);
  check("Voll mit Gehörten: Import abgelehnt", !n.import(k2, 2, "Liste", true, 1, 1) && n.match(k2, 3, o, 4) == 0);
  }

  printf(fails ? "%d FEHLER\n" : "Paketpfade: alle Tests OK\n", fails);
  return fails ? 1 : 0;
}
