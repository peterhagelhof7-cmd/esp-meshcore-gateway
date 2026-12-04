#pragma once

#include <Arduino.h>

// Absturz-Speicherabzug auswerten (docs/entscheidungen.md E49, 0.12.1).
//
// Bei einem Absturz (Panic, Watchdog) schreibt das ESP-IDF einen Coredump im
// ELF-Format in die Partition "coredump" (default_16MB.csv, 64 KB). Diese
// Firmware liest ihn beim Start aus: Task, Absturzadresse, Ursache und
// Aufrufkette kommen einmal ins Ereignis-Log ("CRASH"), der ganze Abzug ist
// über die Web-API herunterladbar und lässt sich mit der passenden firmware.elf
// auswerten (esp-coredump info_corefile).
namespace coredump {

struct Info {
  bool present = false;
  uint32_t size = 0;
  String task;
  uint32_t pc = 0;
  uint32_t cause = 0;       // Xtensa EXCCAUSE
  uint32_t vaddr = 0;       // Xtensa EXCVADDR
  String backtrace;         // "0x4200abcd 0x4200ef01 ..."
  bool btCorrupted = false;
  String elfSha;            // Anfang des ELF-SHA256 der abgestürzten Firmware
};

// Nach event_log::begin() aufrufen. Schreibt einen neuen Abzug einmal ins Log.
void begin();
// Nur aus Web-Handlern (AsyncTCP-Task) oder nach begin() lesen.
Info info();
// Rohdaten lesen (für den Download); liefert gelesene Bytes, 0 = Ende/Fehler.
size_t read(size_t offset, uint8_t* out, size_t maxLen);
// Abzug löschen (danach meldet info() present=false).
bool erase();

}  // namespace coredump
