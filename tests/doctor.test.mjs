// Tests for the code doctor. Run with:  node tests/doctor.test.mjs
import { createRequire } from "node:module";
const require = createRequire(import.meta.url);
const { diagnose, fromTidal } = require("../js/doctor.js");

const sounds = new Set(["bd", "sd", "hh", "cp", "arpy", "casio", "piano", "sawtooth", "square", "triangle", "sine", "tabla", "big_kick"]);
const functions = new Set(["s", "sound", "note", "n", "stack", "setcpm", "setcps", "fast", "slow", "rev", "jux", "every", "room", "gain", "delay", "pan", "lpf", "scale", "degradeBy", "sometimes", "speed"]);
const methods = new Set([...functions]);
const ctx = { sounds, functions, methods, preferredSounds: ["bd", "sd", "hh", "cp"] };

const cases = [
  // [description, code, expected hint id, expected fixed code (or null for "no fix")]
  ["curly quotes", 's(“bd sd”)', "curly-quotes", 's("bd sd")'],
  ["missing closing quote", 's("bd sd)', "open-quote", 's("bd sd")'],
  ["missing ] in mini-notation", 's("bd [sd sd")', "mini-missing", 's("bd [sd sd]")'],
  ["missing > in mini-notation", 'note("c <e g")', "mini-missing", 'note("c <e g>")'],
  ["extra ] in mini-notation", 's("bd sd]")', "mini-extra", 's("bd sd")'],
  ["missing )", 's("bd").room(0.5', "paren-missing", 's("bd").room(0.5)'],
  ["missing ) before next layer", '$: s("bd").fast(2\n$: s("hh*8")', "paren-missing", '$: s("bd").fast(2)\n$: s("hh*8")'],
  ["extra )", 's("bd"))', "paren-extra", 's("bd")'],
  ["$ without colon", '$ s("bd")', "dollar-colon", '$: s("bd")'],
  ["decimal comma", 's("bd").room(0,5)', "decimal-comma", 's("bd").room(0.5)'],
  ["missing comma in every", 's("bd sd").every(4 fast(2))', "missing-comma", 's("bd sd").every(4, fast(2))'],
  ["missing dot on same line", 's("bd") room(0.5)', "missing-dot", 's("bd").room(0.5)'],
  ["missing dot on next line", 's("bd")\n  room(0.5)', "missing-dot", 's("bd")\n  .room(0.5)'],
  ["typo in method", 's("bd").fsat(2)', "unknown-function", 's("bd").fast(2)'],
  ["capital letter", 'S("bd")', "unknown-function", 's("bd")'],
  ["typo in sound", 's("bd sdd hh")', "unknown-sound", 's("bd sd hh")'],
  ["unknown sound, no guess", 's("bd xyzzyq")', "unknown-sound", null],
  ["notes written with s()", 's("c e g")', "notes-in-s", 'note("c e g")'],
  ["two patterns without $:", 's("bd*4")\ns("hh*8")', "only-last-plays", '$: s("bd*4")\n$: s("hh*8")'],
  ["Tidal code", 'd1 $ s "bd sd" # room 0.3', "tidal-syntax", '$: s("bd sd").room(0.3)'],
  ["misspelled word without brackets", { code: 's("bd").every(4, revv)', error: new Error("revv is not defined") }, "not-defined", 's("bd").every(4, rev)'],
  ["word that should be in quotes", { code: 's(bd)', error: new Error("bd is not defined") }, "not-defined", null],
  ["correct code has no hints", '$: s("bd sd [~ bd] hh").room(0.3).every(4, fast(2))', null, null],
  ["sample numbers are fine", 's("bd:3 hh:2 cp(3,8)")', null, null],
  ["names with _ are one word", 's("big_kick:1 ~ big_kick")', null, null],
  ["_ on its own stretches a step", 's("bd _ _ sd")', null, null],
  ["comments are ignored", '// s("bd" room(\ns("bd")', null, null],
];

const tidal = [
  ['d1 $ s "bd*2 sd"', '$: s("bd*2 sd")'],
  ['d1 $ fast 2 $ s "bd sd" # gain 0.8', '$: s("bd sd").gain(0.8).fast(2)'],
  ['d2 $ every 4 (fast 2) $ n "0 2" # s "superpiano"', '$: n("0 2").s("piano").every(4, fast(2))'],
  ['d1 $ jux rev $ s "arpy*4" # room 0.3 # cutoff 800', '$: s("arpy*4").room(0.3).lpf(800).jux(rev)'],
  ['d1 $ sometimes (# speed 2) $ s "hh*8"', '$: s("hh*8").sometimes(x => x.speed(2))'],
  ['d1 $ n (scale "major" "0 2 4") # s "superpiano"', '$: n("0 2 4").scale("C:major").s("piano")'],
  ['setcps 0.5\nd1 $ s "bd"\n  # room 0.2', 'setcps(0.5)\n$: s("bd").room(0.2)'],
  ['hush', "// hush — press Stop to silence everything"],
];

let fail = 0;
for (const [desc, input, id, fixed] of cases) {
  const code = typeof input === "string" ? input : input.code;
  const hints = diagnose(code, { ...ctx, error: input.error });
  const h = hints[0];
  const ok = id === null ? hints.length === 0 : h && h.id === id && (fixed === null ? !h.fix : h.fix === fixed);
  if (!ok) { fail++; console.log(`✗ ${desc}\n    code: ${JSON.stringify(code)}\n    got:  ${JSON.stringify(hints.map((x) => ({ id: x.id, fix: x.fix })))}`); }
  else console.log(`✓ ${desc}`);
}
for (const [src, want] of tidal) {
  const got = fromTidal(src);
  if (got !== want) { fail++; console.log(`✗ tidal: ${JSON.stringify(src)}\n    want: ${JSON.stringify(want)}\n    got:  ${JSON.stringify(got)}`); }
  else console.log(`✓ tidal: ${src.split("\n")[0]}`);
}
console.log(fail ? `\n${fail} failed` : "\nall passed");
process.exit(fail ? 1 : 0);
