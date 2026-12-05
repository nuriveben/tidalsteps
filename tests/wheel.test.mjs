// Tests for the Loop Wheel code model. Run with:  node tests/wheel.test.mjs
import * as W from "../js/wheel.js";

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

// a line the wheel can't draw becomes a locked ring: kept exactly, still plays
const lockedRings = [
  ['effects on a ring', 's("bd*4").room(0.3)'],
  ['two sounds in one ring', 's("bd sd")'],
  ['mini-notation groups', 's("bd [sd sd]")'],
  ['more than 16 steps', 's("hh*32")'],
  ['notes', 'note("c e g").s("piano")'],
  ['arrow function', 's("hh*8").every(4, x => x.fast(2))'],
];
for (const [desc, line] of lockedRings) {
  const c = `setcpm(30)\n\nconst A = stack(\n  s("bd*4"),\n  ${line},\n)\n\n$: A`;
  const p = W.parse(c);
  const r = p && p.loops[0].rings[1];
  ok(`locked ring: ${desc}`, r && r.raw === line, JSON.stringify(r));
  ok(`locked ring kept exactly: ${desc}`, p && W.generate(p).includes(`  ${line},\n`), p && W.generate(p));
}
const withComment = W.parse('const A = stack(\n  // drums first\n  s("bd*4"), // kick\n  note("c e").s("piano"), // my tune\n  // note("g").s("bass"),  muted\n)\n$: A');
ok("comments and a muted locked ring parse", withComment && withComment.loops[0].rings.length === 4, JSON.stringify(withComment));
const wc = withComment && W.generate(withComment);
ok("comment lines and trailing comments are kept", wc && wc.includes("  // drums first\n") && wc.includes('s("bd*4"),  // kick') && wc.includes('note("c e").s("piano"),  // my tune'), wc);
ok("muted locked ring stays muted", withComment && withComment.loops[0].rings[3].mute === true && withComment.loops[0].rings[3].raw === 'note("g").s("bass")');
ok("round trip with locked rings is stable", wc && W.generate(W.parse(wc)) === wc);

// whole code the wheel can't follow -> null (the code still plays, the wheel steps aside)
const locked = [
  ['free code', '$: s("bd*4")\n$: s("hh*8")'],
  ['loop defined but not played', 'const A = stack(\n  s("bd"),\n)\nconst B = stack(\n  s("sd"),\n)\n$: A'],
  ['missing closing bracket', 'const A = stack(\n  s("bd")\n$: A'],
  ['a ring over two lines', 'const A = stack(\n  s("bd*4").every(2,\n    x => x.fast(2)),\n)\n$: A'],
  ['only comments in a loop', 'const A = stack(\n  // nothing\n)\n$: A'],
];
for (const [desc, c] of locked) ok(`locked: ${desc}`, W.parse(c) === null);

// variations (bd:2) and velocity per step
const v = W.parse('const A = stack(\n  s("bd ~ bd:2 ~").velocity("1 ~ .5 ~"),\n  s("hh:1*4"),\n)\n$: A');
const vr = v && v.loops[0].rings[0];
ok("variation per step", vr && vr.s === "bd" && vr.n.join() === "0,0,2,0", JSON.stringify(vr));
ok("velocity per step", vr && vr.vel[2] === 0.5 && vr.vel[0] === 1);
ok("hh:1*4 keeps its variation", v && v.loops[0].rings[1].s === "hh" && v.loops[0].rings[1].n.join() === "1,1,1,1");
const vc = v && W.generate(v);
ok("variation and velocity written back", vc && vc.includes('s("bd ~ bd:2 ~").velocity("1 ~ .5 ~"),') && vc.includes('s("hh:1*4"),'), vc);
ok("no .velocity when every hit is 1", W.generate(W.parse('const A = stack(\n  s("bd ~ bd ~").velocity("1 ~ 1 ~"),\n)\n$: A')).includes('s("bd ~ bd ~"),'));
ok("bad velocity makes a locked ring", (W.parse('const A = stack(\n  s("bd ~").velocity("2 ~"),\n)\n$: A') || { loops: [{ rings: [{}] }] }).loops[0].rings[0].raw !== undefined);
ok("mixed sounds with variations is a locked ring", W.parse('const A = stack(\n  s("bd:1 sd:1"),\n)\n$: A').loops[0].rings[0].raw === 's("bd:1 sd:1")');

// resample keeps hits near their place
ok("resample 4 -> 8", W.resample([1, 0, 1, 0], 8).join("") === "10001000");
ok("resample 8 -> 4", W.resample([0, 0, 1, 0, 0, 0, 1, 0], 4).join("") === "0101");
const rr = W.makeRing("bd", [1, 0, 1, 0], false, [0, 0, 3, 0], [1, 1, 0.4, 1]);
W.resizeRing(rr, 8);
ok("resizeRing carries variation and velocity", rr.steps.join("") === "10001000" && rr.n[4] === 3 && rr.vel[4] === 0.4, JSON.stringify(rr));

// Euclid
ok("euclid 3 over 8", W.euclid(3, 8).join("") === "10010010");
ok("euclid 4 over 16", W.euclid(4, 16).join("") === "1000100010001000");
ok("spread keeps the hit count", W.spread([1, 1, 1, 0, 0, 0, 0, 0]).join("") === "10010010");
ok("spread again turns it one step", W.spread([1, 0, 0, 1, 0, 0, 1, 0]).join("") === W.euclid(3, 8, 1).join(""));
ok("spread on an empty ring adds 3 over 8", W.spread(new Array(8).fill(0)).join("") === "10010010");

// reorder the chain
const mm = W.defaultModel();
ok("moveLoop", W.moveLoop(mm, 1, 0) && mm.loops.map((l) => l.name).join("") === "BA");
ok("moved chain writes arrange in the new order", W.generate(mm).includes("$: arrange([2, B], [4, A])") && W.generate(mm).indexOf("const B") < W.generate(mm).indexOf("const A"));

// loopAt follows the arrange chain
const lm = { loops: [{ repeat: 4 }, { repeat: 2 }] };
ok("loopAt", [0, 3.9, 4, 5.5, 6, 11].map((c) => W.loopAt(lm, c)).join("") === "001101");

console.log(fail ? `\n${fail} failed` : "\nall passed");
process.exit(fail ? 1 : 0);
