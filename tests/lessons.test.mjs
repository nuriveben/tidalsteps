// Tests for the lesson list. Run with:  node tests/lessons.test.mjs
// (Each lesson's check() needs Strudel, so the app's self-test covers those.)
import { LESSONS, lessonIndex } from "../js/lessons.js";
import * as W from "../js/wheel.js";
import { mergeLessons } from "../js/backup.js";

let fail = 0;
const ok = (desc, cond, extra) => { if (cond) console.log(`✓ ${desc}`); else { fail++; console.log(`✗ ${desc}${extra ? "\n    " + extra : ""}`); } };

const ids = LESSONS.map((l) => l.id);
ok("lesson ids are unique", new Set(ids).size === ids.length);
for (const l of LESSONS) {
  ok(`${l.id}: has title, body, code, tidal, goal, hints and check`,
    l.title && l.body && l.code && l.tidal && l.goal && Array.isArray(l.hints) && typeof l.check === "function");
}

const wheel = LESSONS.filter((l) => l.wheel);
ok("the course starts on the wheel", LESSONS[0].wheel === true && wheel.length >= 4);
ok("wheel lessons come first", LESSONS.slice(0, wheel.length).every((l) => l.wheel));
ok("the first wheel lessons hide the code, the later ones open it", wheel[0].codeHidden && !wheel[wheel.length - 1].codeHidden);
for (const l of wheel) ok(`${l.id}: starting code draws on the wheel`, !!W.parse(l.code), l.code);
for (const l of wheel) ok(`${l.id}: starting code has no locked rings`, W.parse(l.code).loops.every((lp) => lp.rings.every((r) => r.raw === undefined)));

// saved progress lands on the same lesson
const firstCode = LESSONS.findIndex((l) => !l.wheel);
ok("new learner starts at the first lesson", lessonIndex({}) === 0);
ok("old save (number only) keeps its lesson", lessonIndex({ lesson: 3 }) === firstCode + 3 && LESSONS[lessonIndex({ lesson: 3 })].id === "repeat");
ok("save with an id", lessonIndex({ lesson: 0, lessonId: "wheel-chain" }) === ids.indexOf("wheel-chain"));
ok("unknown id falls back to the number", lessonIndex({ lesson: 1, lessonId: "gone" }) === firstCode + 1);
ok("backup from before the wheel lands on the same lesson", mergeLessons({ done: {} }, { done: {}, codes: {}, lesson: 2 }, lessonIndex).lesson === firstCode + 2);

console.log(fail ? `\n${fail} failed` : "\nall passed");
process.exit(fail ? 1 : 0);
