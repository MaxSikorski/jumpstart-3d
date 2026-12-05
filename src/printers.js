// Printers and how they handle more than one filament (like Orca Slicer's printer profiles):
//   tools.kind  "single"  one nozzle, one filament (swap by hand)
//               "mmu"     one nozzle fed by a spool switcher (AMS, CFS, Canvas, IFS, MMU3):
//                         every change unloads, loads and purges ("flushes") the old color
//               "heads"   independent toolheads / nozzles (tool changers, dual nozzle, Vortek):
//                         each filament keeps its own nozzle, so a change is a quick swap with
//                         only a small prime; more filaments than heads share a head (and flush)
//   heads: nozzles that can hold different filaments, slots: most filaments at once,
//   swap: seconds per head change, load: seconds to unload + load a spool (purge time is added),
//   prime: mm³ primed after a head swap, wSingle / wDual: printable width with one / both
//   nozzles (dual-nozzle printers), sys: what it's called.
export const PRINTERS = {
  // Bambu Lab
  a1mini: { brand: "Bambu Lab", name: "Bambu Lab A1 mini", w: 180, d: 180, h: 180, tools: { kind: "mmu", heads: 1, slots: 4, load: 30, sys: "AMS lite" } },
  a1: { brand: "Bambu Lab", name: "Bambu Lab A1", w: 256, d: 256, h: 256, tools: { kind: "mmu", heads: 1, slots: 4, load: 30, sys: "AMS lite" } },
  a2l: { brand: "Bambu Lab", name: "Bambu Lab A2L", w: 330, d: 320, h: 325, tools: { kind: "mmu", heads: 1, slots: 19, load: 30, sys: "AMS lite + AMS units" } },
  p1s: { brand: "Bambu Lab", name: "Bambu Lab P1S / P1P", w: 256, d: 256, h: 256, tools: { kind: "mmu", heads: 1, slots: 16, load: 25, sys: "AMS" } }, // jumpstart-3d: 256 mm tall as Bambu Lab documents (src/printerpresets.js; his 3.0 says 250)
  p2s: { brand: "Bambu Lab", name: "Bambu Lab P2S", w: 256, d: 256, h: 256, tools: { kind: "mmu", heads: 1, slots: 16, load: 22, sys: "AMS 2 Pro" } },
  x1: { brand: "Bambu Lab", name: "Bambu Lab X1 Carbon / X1E", w: 256, d: 256, h: 256, tools: { kind: "mmu", heads: 1, slots: 16, load: 25, sys: "AMS" } }, // jumpstart-3d: 256 mm tall as Bambu Lab documents for the X1 and X1 Carbon (src/printerpresets.js; his 3.0 says 250)
  x2d: { brand: "Bambu Lab", name: "Bambu Lab X2D (dual nozzle)", w: 256, d: 256, h: 260, tools: { kind: "heads", heads: 2, slots: 16, swap: 12, prime: 30, load: 25, lr: true, sys: "dual nozzle + AMS" } },
  h2s: { brand: "Bambu Lab", name: "Bambu Lab H2S", w: 340, d: 320, h: 340, tools: { kind: "mmu", heads: 1, slots: 24, load: 25, sys: "AMS 2 Pro / AMS HT" } },
  h2d: { brand: "Bambu Lab", name: "Bambu Lab H2D / H2D Pro (dual nozzle)", w: 350, d: 320, h: 325, tools: { kind: "heads", heads: 2, slots: 24, swap: 12, prime: 30, load: 25, lr: true, wSingle: 325, wDual: 300, sys: "dual nozzle + AMS" } },
  h3c: { brand: "Bambu Lab", name: "Bambu Lab H3C (Swaptek, 9 PrintTools)", w: 330, d: 320, h: 325, tools: { kind: "heads", heads: 9, slots: 24, swap: 6, prime: 31, load: 25, sys: "Swaptek tool changer (9 PrintTools; tool 9 takes 2.85 mm TPU) + AMS 3H" } },
  h2c: { brand: "Bambu Lab", name: "Bambu Lab H2C (Vortek, 7 hotends)", w: 350, d: 320, h: 325, tools: { kind: "heads", heads: 7, slots: 24, swap: 25, prime: 15, load: 25, wSingle: 325, wDual: 300, sys: "Vortek hotend swapping (1 left + 6 right) + AMS" } },
  // Creality
  ender3: { brand: "Creality", name: "Creality Ender-3", w: 220, d: 220, h: 250, tools: { kind: "single" } },
  k1: { brand: "Creality", name: "Creality K1 / K1C / K1 SE", w: 220, d: 220, h: 250, tools: { kind: "single" } },
  k1max: { brand: "Creality", name: "Creality K1 Max", w: 300, d: 300, h: 300, tools: { kind: "single" } },
  k2se: { brand: "Creality", name: "Creality K2 SE", w: 220, d: 215, h: 245, tools: { kind: "mmu", heads: 1, slots: 16, load: 40, sys: "CFS" } },
  k2: { brand: "Creality", name: "Creality K2", w: 260, d: 260, h: 260, tools: { kind: "mmu", heads: 1, slots: 16, load: 40, sys: "CFS" } },
  k2pro: { brand: "Creality", name: "Creality K2 Pro", w: 300, d: 300, h: 300, tools: { kind: "mmu", heads: 1, slots: 16, load: 40, sys: "CFS" } },
  k2plus: { brand: "Creality", name: "Creality K2 Plus", w: 350, d: 350, h: 350, tools: { kind: "mmu", heads: 1, slots: 16, load: 40, sys: "CFS" } },
  // Elegoo
  cc: { brand: "Elegoo", name: "Elegoo Centauri Carbon", w: 256, d: 256, h: 256, tools: { kind: "single" } },
  cc2: { brand: "Elegoo", name: "Elegoo Centauri Carbon 2", w: 256, d: 256, h: 256, tools: { kind: "mmu", heads: 1, slots: 4, load: 45, sys: "CANVAS" } },
  // Flashforge
  ff5m: { brand: "Flashforge", name: "Flashforge Adventurer 5M / 5M Pro", w: 220, d: 220, h: 220, tools: { kind: "single" } },
  ffad5x: { brand: "Flashforge", name: "Flashforge AD5X", w: 220, d: 220, h: 220, tools: { kind: "mmu", heads: 1, slots: 4, load: 45, sys: "IFS" } },
  creator5: { brand: "Flashforge", name: "Flashforge Creator 5 (4 toolheads)", w: 256, d: 256, h: 256, tools: { kind: "heads", heads: 4, slots: 4, swap: 10, prime: 15, sys: "4-toolhead tool changer" } },
  creator5pro: { brand: "Flashforge", name: "Flashforge Creator 5 Pro (4 toolheads)", w: 256, d: 256, h: 256, tools: { kind: "heads", heads: 4, slots: 4, swap: 10, prime: 15, sys: "4-toolhead tool changer, heated chamber" } },
  // Prusa
  mini: { brand: "Prusa", name: "Prusa MINI+", w: 180, d: 180, h: 180, tools: { kind: "single" } },
  // the MK3 family: the original MK3, MK3S and MK3S+ (Marlin, 250 × 210 × 210), the MK3.5 / MK3.5S
  // upgrade (input shaping, 220 mm tall) and the MK3.9 / MK3.9S (MK4 electronics and Nextruder in an MK3 frame)
  mk3: { brand: "Prusa", name: "Prusa i3 MK3 (+ MMU2)", w: 250, d: 210, h: 210, tools: { kind: "mmu", heads: 1, slots: 5, load: 45, sys: "MMU2" } },
  mk3s: { brand: "Prusa", name: "Prusa i3 MK3S (+ MMU2S)", w: 250, d: 210, h: 210, tools: { kind: "mmu", heads: 1, slots: 5, load: 40, sys: "MMU2S" } },
  mk3splus: { brand: "Prusa", name: "Prusa i3 MK3S+ (+ MMU3)", w: 250, d: 210, h: 210, tools: { kind: "mmu", heads: 1, slots: 5, load: 35, sys: "MMU3" } },
  mk35: { brand: "Prusa", name: "Prusa MK3.5 (+ MMU3)", w: 250, d: 210, h: 220, tools: { kind: "mmu", heads: 1, slots: 5, load: 35, sys: "MMU3" } },
  mk35s: { brand: "Prusa", name: "Prusa MK3.5S (+ MMU3)", w: 250, d: 210, h: 220, tools: { kind: "mmu", heads: 1, slots: 5, load: 35, sys: "MMU3" } },
  mk39: { brand: "Prusa", name: "Prusa MK3.9 (+ MMU3)", w: 250, d: 210, h: 220, tools: { kind: "mmu", heads: 1, slots: 5, load: 30, sys: "MMU3" } },
  mk39s: { brand: "Prusa", name: "Prusa MK3.9S (+ MMU3)", w: 250, d: 210, h: 220, tools: { kind: "mmu", heads: 1, slots: 5, load: 30, sys: "MMU3" } },
  mk4: { brand: "Prusa", name: "Prusa MK4S (+ MMU3)", w: 250, d: 210, h: 220, tools: { kind: "mmu", heads: 1, slots: 5, load: 30, sys: "MMU3" } },
  core1: { brand: "Prusa", name: "Prusa CORE One (+ MMU3)", w: 250, d: 220, h: 270, tools: { kind: "mmu", heads: 1, slots: 5, load: 30, sys: "MMU3" } },
  core1l: { brand: "Prusa", name: "Prusa CORE One L", w: 300, d: 300, h: 330, tools: { kind: "single" } },
  core1lindx4: { brand: "Prusa", name: "Prusa CORE One L INDX (4 tools)", w: 298, d: 275, h: 330, tools: { kind: "heads", heads: 4, slots: 4, swap: 12, prime: 10, sys: "INDX tool changer" } },
  core1lindx8: { brand: "Prusa", name: "Prusa CORE One L INDX (8 tools)", w: 298, d: 275, h: 330, tools: { kind: "heads", heads: 8, slots: 8, swap: 12, prime: 10, sys: "INDX tool changer" } },
  xl1: { brand: "Prusa", name: "Prusa XL (1 toolhead)", w: 360, d: 360, h: 360, tools: { kind: "single" } },
  xl2: { brand: "Prusa", name: "Prusa XL (2 toolheads)", w: 360, d: 360, h: 360, tools: { kind: "heads", heads: 2, slots: 2, swap: 10, prime: 15, sys: "tool changer" } },
  xl5: { brand: "Prusa", name: "Prusa XL (5 toolheads)", w: 360, d: 360, h: 360, tools: { kind: "heads", heads: 5, slots: 5, swap: 10, prime: 15, sys: "tool changer" } },
  // FLSUN (delta: a round bed, measured by its diameter)
  qqs: { brand: "FLSUN", name: "FLSUN QQ-S / QQ-S Pro (delta)", w: 260, d: 260, h: 360, round: true, tools: { kind: "single" } },
  // Snapmaker
  u1: { brand: "Snapmaker", name: "Snapmaker U1 (4 toolheads)", w: 270, d: 270, h: 270, tools: { kind: "heads", heads: 4, slots: 4, swap: 5, prime: 15, sys: "SnapSwap tool changer" } },
  // Voron
  voron: { brand: "Voron", name: "Voron 2.4 350", w: 350, d: 350, h: 325, tools: { kind: "single" } },
};
