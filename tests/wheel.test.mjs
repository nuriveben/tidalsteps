// Tests for the Loop Wheel code model. Run with:  node tests/wheel.test.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const W = require("../js/wheel.js");

let fail = 0;
const ok = (desc, cond, extra) => { if (cond) console.log(`✓ ${desc}`); else { fail++; console.log(`✗ ${desc}${extra ? "\n    " + extra : ""}`); } };

// round trip: default model -> code -> model -> same code
const code = W.defaultCode();
const m = W.parse(code);
ok("default code parses", !!m, code);
ok("round trip is stable", m && W.generate(m) === code, m && W.generate(m));
ok("bpm read from setcpm(120/4)", m && m.bpm === 120);
ok("two loops in arrange order", m && m.loops.map((l) => l.name + l.repeat).join() === "A4,B2");
ok("bd*4 reads as 4 hits", m && m.loops[0].rings[0].steps.join("") === "1111");

// muted ring and an empty ring keep their sound
const m2 = W.parse(`setcpm(30)
const A = stack(
  s("bd ~ bd ~"),
  // s("hh*8"),  muted
  s("~ ~ ~ ~"),  // cp
)
$: A`);
ok("setcpm(30) means 120 BPM", m2 && m2.bpm === 120);
ok("muted ring", m2 && m2.loops[0].rings[1].mute === true && m2.loops[0].rings[1].steps.length === 8);
ok("empty ring keeps its sound from the comment", m2 && m2.loops[0].rings[2].s === "cp");
ok("single loop with $: A", m2 && m2.loops.length === 1 && m2.loops[0].repeat === 1);
ok("empty ring round trip", m2 && W.parse(W.generate(m2)).loops[0].rings[2].s === "cp");

// things the wheel can't draw -> null (the code still plays, the wheel steps aside)
const locked = [
  ['effects on a ring', 'const A = stack(\n  s("bd*4").room(0.3),\n)\n$: A'],
  ['two sounds in one ring', 'const A = stack(\n  s("bd sd"),\n)\n$: A'],
  ['mini-notation groups', 'const A = stack(\n  s("bd [sd sd]"),\n)\n$: A'],
  ['more than 16 steps', 'const A = stack(\n  s("hh*32"),\n)\n$: A'],
  ['free code', '$: s("bd*4")\n$: s("hh*8")'],
  ['loop defined but not played', 'const A = stack(\n  s("bd"),\n)\nconst B = stack(\n  s("sd"),\n)\n$: A'],
  ['missing closing bracket', 'const A = stack(\n  s("bd")\n$: A'],
];
for (const [desc, c] of locked) ok(`locked: ${desc}`, W.parse(c) === null);

// resample keeps hits near their place
ok("resample 4 -> 8", W.resample([1, 0, 1, 0], 8).join("") === "10001000");
ok("resample 8 -> 4", W.resample([0, 0, 1, 0, 0, 0, 1, 0], 4).join("") === "0101");

// loopAt follows the arrange chain
const lm = { loops: [{ repeat: 4 }, { repeat: 2 }] };
ok("loopAt", [0, 3.9, 4, 5.5, 6, 11].map((c) => W.loopAt(lm, c)).join("") === "001101");

console.log(fail ? `\n${fail} failed` : "\nall passed");
process.exit(fail ? 1 : 0);
