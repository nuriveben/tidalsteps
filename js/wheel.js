/*
 * Loop Wheel — a circular step view of loop code.
 *
 * Every loop is code. The wheel reads the code in the editor and draws it;
 * tapping the wheel rewrites the code. The code is always what plays.
 *
 * Code shape the wheel understands:
 *
 *   setcpm(120/4)
 *
 *   const A = stack(
 *     s("bd*4"),
 *     s("~ ~ sd ~ ~ ~ sd ~"),
 *     // s("hh*8"),  muted
 *   )
 *
 *   $: arrange([4, A], [2, B])
 *
 * One ring = one s("…") line: one sound, 1–16 steps. A step can pick a
 * variation of the sound (bd:2), and .velocity("1 ~ .5 ~") sets how hard
 * each hit plays (1 = as it is). One loop = one stack().
 *
 * A line in a stack() that the wheel can't draw (effects, notes, groups…)
 * becomes a locked ring: it keeps its code exactly and still plays.
 * Code outside that shape makes the whole wheel step aside; it still plays.
 */
import { SOUNDS } from "./lessons.js";
import { MySounds } from "./mysounds.js";

const MAX_STEPS = 16, MAX_RINGS = 6, MAX_LOOPS = 6, MAX_VARIATION = 99;
const NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_.-]*$/;
const TOKEN_RE = /^([A-Za-z0-9_][A-Za-z0-9_.-]*)(?::(\d+))?$/;

/* ---------------- model <-> code ---------------- */
// a ring the wheel can draw: one sound, a hit or rest per step, plus a variation and velocity per step
function makeRing(s, steps, mute = false, n = null, vel = null) {
  return { s, steps, n: n || steps.map(() => 0), vel: vel || steps.map(() => 1), mute };
}

function parseMini(str, hint) {
  const t = str.trim();
  let m = /^(\S+)\*(\d+)$/.exec(t);
  if (m) {
    const tok = TOKEN_RE.exec(m[1]), k = +m[2];
    if (!tok || k < 1 || k > MAX_STEPS) return null;
    return makeRing(tok[1], new Array(k).fill(1), false, new Array(k).fill(+(tok[2] || 0)));
  }
  if (!t) return null;
  const toks = t.split(/\s+/);
  if (toks.length > MAX_STEPS) return null;
  let s = null;
  const steps = [], n = [];
  for (const k of toks) {
    if (k === "~") { steps.push(0); n.push(0); continue; }
    const tok = TOKEN_RE.exec(k);
    if (!tok) return null;
    if (s && s !== tok[1]) return null; // one sound per ring
    s = tok[1];
    steps.push(1);
    n.push(+(tok[2] || 0));
  }
  s = s || hint;
  if (!s || !NAME_RE.test(s)) return null;
  if (n.some((x) => x > MAX_VARIATION)) return null;
  return makeRing(s, steps, false, n);
}

// .velocity("1 ~ .5 ~"): one number (0–1) or ~ per step
function parseVelocity(str, ring) {
  const toks = str.trim().split(/\s+/);
  if (toks.length !== ring.steps.length) return false;
  for (let j = 0; j < toks.length; j++) {
    if (toks[j] === "~") { if (ring.steps[j]) return false; continue; }
    if (!/^(?:0|1|0?\.\d+|1\.0*)$/.test(toks[j])) return false;
    ring.vel[j] = +toks[j];
  }
  return true;
}

// Split one line into [code, "// comment"] and check that the code's brackets and
// quotes are balanced (so a locked ring can be written back exactly). null if not.
function splitLine(t) {
  const want = [];
  let q = null;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === "\\") i++; else if (c === q) q = null; continue; }
    if (c === '"' || c === "'" || c === "`") q = c;
    else if (c === "/" && t[i + 1] === "/") return q || want.length ? null : [t.slice(0, i).trim(), t.slice(i).trim()];
    else if ("([{".includes(c)) want.push(")]}"["([{".indexOf(c)]);
    else if (")]}".includes(c) && want.pop() !== c) return null;
  }
  return q || want.length ? null : [t.trim(), ""];
}

const RING_RE = /^s\("([^"]*)"\)(?:\.velocity\("([^"]*)"\))?$/;

// one line inside a stack(): a ring, a locked ring, a comment, undefined (blank) or null (can't keep it)
function parseRing(line) {
  const t = line.trim();
  if (!t) return undefined;
  let mute = false, body, note = "";
  const mm = /^\/\/\s*(.*?),?\s+muted$/.exec(t);
  if (mm) { mute = true; body = mm[1]; }
  else if (t.startsWith("//")) return { comment: t };
  else {
    const parts = splitLine(t);
    if (!parts) return null;
    [body, note] = parts;
    body = body.replace(/\s*,$/, "");
  }
  const hint = (/^\/\/\s*([A-Za-z0-9_][A-Za-z0-9_.-]*)$/.exec(note) || [])[1];
  const m = RING_RE.exec(body);
  if (m) {
    const r = parseMini(m[1], hint);
    if (r && (m[2] === undefined || parseVelocity(m[2], r))) {
      r.mute = mute;
      if (note && !(hint && !r.steps.some((x) => x))) r.note = note;
      return r;
    }
  }
  if (!body || !splitLine(body) || /^[)\]},]/.test(body)) return null;
  return note ? { raw: body, mute, note } : { raw: body, mute };
}

function parse(code) {
  const lines = String(code).split("\n");
  let bpm = null, order = null;
  const defs = new Map();
  let i = 0;
  while (i < lines.length) {
    const L = lines[i].trim();
    let m;
    if (!L || L.startsWith("//")) { i++; continue; }
    if ((m = /^setcpm\(\s*(\d+(?:\.\d+)?)\s*(\/\s*4\s*)?\)\s*;?$/.exec(L))) {
      bpm = m[2] ? +m[1] : +m[1] * 4;
      i++; continue;
    }
    if ((m = /^const\s+([A-Z])\s*=\s*stack\(\s*$/.exec(L))) {
      const name = m[1];
      if (defs.has(name)) return null;
      const rings = [];
      i++;
      while (i < lines.length && !/^\)\s*;?$/.test(lines[i].trim())) {
        const r = parseRing(lines[i]);
        if (r === null) return null;
        if (r) rings.push(r);
        i++;
      }
      const count = rings.filter((r) => !r.comment).length;
      if (i >= lines.length || !count || count > MAX_RINGS) return null;
      defs.set(name, rings);
      i++; continue;
    }
    if ((m = /^\$:\s*arrange\((.*)\)\s*;?$/.exec(L))) {
      if (order) return null;
      order = [];
      const rest = m[1].replace(/\[\s*(\d+)\s*,\s*([A-Z])\s*\]/g, (_, n, name) => { order.push({ name, repeat: +n }); return ""; });
      if (rest.replace(/[\s,]/g, "") !== "") return null;
      i++; continue;
    }
    if ((m = /^\$:\s*([A-Z])\s*;?$/.exec(L))) {
      if (order) return null;
      order = [{ name: m[1], repeat: 1 }];
      i++; continue;
    }
    return null;
  }
  if (!order || !order.length || order.length > MAX_LOOPS) return null;
  const used = new Set();
  const loops = [];
  for (const o of order) {
    if (!defs.has(o.name) || used.has(o.name) || o.repeat < 1) return null;
    used.add(o.name);
    loops.push({ name: o.name, repeat: o.repeat, rings: defs.get(o.name) });
  }
  if (used.size !== defs.size) return null; // a loop that's defined but never played
  return { bpm: bpm || 120, loops };
}

const tok = (r, j) => (r.n[j] ? `${r.s}:${r.n[j]}` : r.s);
const num = (v) => String(+v.toFixed(2)).replace(/^0\./, ".");

function mini(r) {
  const hits = r.steps.map((x, j) => (x ? j : -1)).filter((j) => j >= 0);
  if (hits.length === r.steps.length && hits.every((j) => r.n[j] === r.n[0]))
    return r.steps.length === 1 ? tok(r, 0) : `${tok(r, 0)}*${r.steps.length}`;
  return r.steps.map((x, j) => (x ? tok(r, j) : "~")).join(" ");
}

function ringCode(r) {
  if (r.raw !== undefined) return r.raw;
  const soft = r.steps.some((x, j) => x && r.vel[j] !== 1);
  return `s("${mini(r)}")` + (soft ? `.velocity("${r.steps.map((x, j) => (x ? num(r.vel[j]) : "~")).join(" ")}")` : "");
}

function generate(model) {
  let t = `// Loop Wheel: each ring is one s("…") line, each loop is one stack().\n`;
  t += `// Change the code or tap the wheel: they stay in sync.\n`;
  t += `setcpm(${+model.bpm.toFixed(2)}/4)\n\n`;
  for (const l of model.loops) {
    t += `const ${l.name} = stack(\n`;
    for (const r of l.rings) {
      if (r.comment) { t += `  ${r.comment}\n`; continue; }
      const tail = r.raw === undefined && !r.steps.some((x) => x) ? `  // ${r.s}` : r.note ? `  ${r.note}` : "";
      t += r.mute ? `  // ${ringCode(r)},  muted\n` : `  ${ringCode(r)},${tail}\n`;
    }
    t += `)\n\n`;
  }
  t += model.loops.length === 1 && model.loops[0].repeat === 1
    ? `$: ${model.loops[0].name}`
    : `$: arrange(${model.loops.map((l) => `[${l.repeat}, ${l.name}]`).join(", ")})`;
  return t;
}

// resize a ring, keeping each hit close to where it was
function resample(steps, n) {
  const old = steps.length, out = new Array(n).fill(0);
  steps.forEach((on, i) => { if (on) out[Math.min(n - 1, Math.floor((i / old) * n + 1e-9))] = 1; });
  return out;
}
// the same for a whole ring: each hit keeps its variation and velocity
function resizeRing(r, k) {
  const old = r.steps.length, steps = new Array(k).fill(0), n = new Array(k).fill(0), vel = new Array(k).fill(1);
  r.steps.forEach((on, i) => {
    if (!on) return;
    const j = Math.min(k - 1, Math.floor((i / old) * k + 1e-9));
    steps[j] = 1; n[j] = r.n[i]; vel[j] = r.vel[i];
  });
  Object.assign(r, { steps, n, vel });
}

// k hits spread as evenly as they can over n steps (Euclidean rhythm), turned by rot
function euclid(k, n, rot = 0) {
  return Array.from({ length: n }, (_, i) => (((((i + rot) % n) * k) % n) < k ? 1 : 0));
}
// Euclid button: spread the ring's hits evenly; pressed again, turn the pattern one step
function spread(steps) {
  const n = steps.length;
  let k = steps.filter((x) => x).length;
  if (k === 0 || k === n) k = Math.max(1, Math.round((n * 3) / 8));
  const now = steps.join("");
  for (let rot = 0; rot < n; rot++) if (euclid(k, n, rot).join("") === now) return euclid(k, n, (rot + 1) % n);
  return euclid(k, n);
}

// move loop i to position j in the chain (the code's order follows)
function moveLoop(model, i, j) {
  if (i === j || i < 0 || j < 0 || i >= model.loops.length || j >= model.loops.length) return false;
  const [l] = model.loops.splice(i, 1);
  model.loops.splice(j, 0, l);
  return true;
}

// which loop (index) plays in cycle c of an arrange()
function loopAt(model, c) {
  const total = model.loops.reduce((a, l) => a + l.repeat, 0);
  let k = ((Math.floor(c) % total) + total) % total;
  for (let i = 0; i < model.loops.length; i++) {
    if (k < model.loops[i].repeat) return i;
    k -= model.loops[i].repeat;
  }
  return 0;
}

const bits = (s) => s.split("").map(Number);
const R = (s, b) => makeRing(s, bits(b));
function defaultModel() {
  return {
    bpm: 120,
    loops: [
      { name: "A", repeat: 4, rings: [R("bd", "1111"), R("sd", "00100010"), R("arpy", "101001"), R("hh", "1011101010111010")] },
      { name: "B", repeat: 2, rings: [R("bd", "1010"), R("cp", "001001"), R("oh", "0101"), R("hh", "11111111")] },
    ],
  };
}

const Model = { parse, generate, resample, resizeRing, euclid, spread, moveLoop, makeRing, loopAt, defaultModel, defaultCode: () => generate(defaultModel()) };
export { parse, generate, resample, resizeRing, euclid, spread, moveLoop, makeRing, loopAt, defaultModel };
export const defaultCode = Model.defaultCode;

/* ---------------- UI ---------------- */
const NS = "http://www.w3.org/2000/svg";
const COLORS = ["#16c2a8", "#f5b14c", "#6fc3ff", "#ff8fb3", "#a7e86b", "#c79bff"];
const R_IN = 44, R_OUT = 156, GAP = 4;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

let api = null, model = null, locked = false, sel = 0, segEls = [], myNames = [], myCounts = new Map(), playTimer = null, raf = null;
let pop = null; // the open slice panel: { i, j } in the selected loop
let press = null, suppressClick = false; // long-press tracking
const LONG_PRESS_MS = 450;
const isRaw = (r) => r.raw !== undefined;
const drawn = (loop) => loop.rings.filter((r) => !r.comment);
const rawLabel = (r) => { const m = /\b(?:s|sound|note|n)\("([^"]{0,24})/.exec(r.raw); return m ? m[1] : "code"; };

function pt(r, a) { return [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)]; }
function sector(r0, r1, a0, a1) {
  const large = a1 - a0 > Math.PI ? 1 : 0;
  const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
  return `M${x0} ${y0}A${r1} ${r1} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 ${large} 0 ${x3} ${y3}Z`;
}
// every slice of every drawn ring; i is the ring's index in loop.rings, v its place on the wheel
function segs(loop) {
  const out = [], n = drawn(loop).length;
  const w = (R_OUT - R_IN - GAP * (n - 1)) / n;
  let v = 0;
  loop.rings.forEach((ring, i) => {
    if (ring.comment) return;
    const r0 = R_IN + v * (w + GAP), r1 = r0 + w, color = COLORS[v % COLORS.length];
    v++;
    if (isRaw(ring)) {
      out.push({ i, j: 0, raw: true, d: sector(r0, r1, 0, 2 * Math.PI - 1e-4), color, mute: ring.mute, rm: (r0 + r1) / 2 });
      return;
    }
    const k = ring.steps.length;
    const pad = k === 1 ? 0 : 1.4 / ((r0 + r1) / 2);
    ring.steps.forEach((on, j) => {
      const a0 = (j / k) * 2 * Math.PI + pad, a1 = ((j + 1) / k) * 2 * Math.PI - pad - (k === 1 ? 1e-4 : 0);
      out.push({ i, j, on, d: sector(r0, r1, a0, a1), color, mute: ring.mute, vel: ring.vel[j], n: ring.n[j], rm: (r0 + r1) / 2, am: (a0 + a1) / 2 });
    });
  });
  return out;
}
const ringColor = (loop, i) => COLORS[loop.rings.slice(0, i).filter((r) => !r.comment).length % COLORS.length];

// a change made on the wheel: rewrite the code, and re-play if playing
function commit() {
  api.setCode(generate(model));
  render();
  if (api.isPlaying()) { clearTimeout(playTimer); playTimer = setTimeout(api.play, 120); }
}

function drawWheel() {
  const svg = $("wheelSvg");
  const loop = model.loops[sel];
  svg.innerHTML = "";
  svg.classList.toggle("locked", locked);
  for (let k = 0; k < 4; k++) {
    const a = (k / 4) * 2 * Math.PI, [x0, y0] = pt(R_OUT + 5, a), [x1, y1] = pt(R_OUT + 12, a);
    const t = document.createElementNS(NS, "line");
    t.setAttribute("class", "w-tick");
    t.setAttribute("x1", x0); t.setAttribute("y1", y0); t.setAttribute("x2", x1); t.setAttribute("y2", y1);
    svg.appendChild(t);
  }
  segEls = loop.rings.map(() => []);
  const groups = loop.rings.map((r) => {
    const g = document.createElementNS(NS, "g");
    if (r.mute) g.setAttribute("class", "w-muted");
    svg.appendChild(g);
    return g;
  });
  for (const s of segs(loop)) {
    const p = document.createElementNS(NS, "path");
    p.setAttribute("d", s.d);
    const ring = loop.rings[s.i];
    if (s.raw) {
      // locked ring: drawn whole, can't be tapped, still plays
      p.setAttribute("class", "w-seg w-raw");
      p.style.fill = s.color;
      p.style.stroke = s.color;
      p.setAttribute("role", "img");
      p.setAttribute("aria-label", `Locked ring, plays as code: ${ring.raw}`);
      const tt = document.createElementNS(NS, "title");
      tt.textContent = `Locked ring (still plays):\n${ring.raw}\nEdit it in the code.`;
      p.appendChild(tt);
      groups[s.i].appendChild(p);
      const [x, y] = pt(s.rm, 0);
      const lab = document.createElementNS(NS, "text");
      lab.setAttribute("class", "w-raw-label");
      lab.setAttribute("x", x); lab.setAttribute("y", y);
      lab.textContent = "🔒";
      groups[s.i].appendChild(lab);
      segEls[s.i][0] = p;
      continue;
    }
    p.setAttribute("class", "w-seg" + (s.on ? " on" : ""));
    if (s.on) { p.style.fill = s.color; p.style.fillOpacity = String(0.3 + 0.7 * s.vel); }
    const extra = s.on ? `, on${s.n ? `, sample ${ring.s}:${s.n}` : ""}${s.vel !== 1 ? `, velocity ${num(s.vel)}` : ""}` : "";
    p.setAttribute("aria-label", `${ring.s}, step ${s.j + 1} of ${ring.steps.length}${extra}`);
    if (!locked) {
      p.setAttribute("tabindex", "0");
      p.setAttribute("role", "button");
      p.setAttribute("aria-pressed", s.on ? "true" : "false");
      p.setAttribute("aria-keyshortcuts", "Shift+Enter");
      const toggle = () => {
        if (suppressClick) { suppressClick = false; return; }
        const st = model.loops[sel].rings[s.i].steps;
        st[s.j] = st[s.j] ? 0 : 1;
        commit();
        const el = segEls[s.i] && segEls[s.i][s.j];
        if (el) el.focus();
      };
      p.addEventListener("click", toggle);
      p.addEventListener("keydown", (e) => {
        if ((e.key === "Enter" && e.shiftKey) || e.key === "ContextMenu") { e.preventDefault(); openPop(s.i, s.j); }
        else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); }
      });
      // long-press (or right-click) opens the slice panel: volume and sample variation
      p.addEventListener("pointerdown", (e) => {
        suppressClick = false;
        if (e.button !== 0) return;
        clearTimeout(press);
        press = setTimeout(() => { press = null; suppressClick = true; openPop(s.i, s.j); }, LONG_PRESS_MS);
      });
      const cancel = () => { clearTimeout(press); press = null; };
      p.addEventListener("pointerup", cancel);
      p.addEventListener("pointerleave", cancel);
      p.addEventListener("pointercancel", cancel);
      p.addEventListener("contextmenu", (e) => { e.preventDefault(); if (press) suppressClick = true; cancel(); openPop(s.i, s.j); });
    }
    if (pop && pop.i === s.i && pop.j === s.j) p.classList.add("picked");
    groups[s.i].appendChild(p);
    segEls[s.i][s.j] = p;
    if (s.on && s.n) {
      const [x, y] = pt(s.rm, s.am);
      const lab = document.createElementNS(NS, "text");
      lab.setAttribute("class", "w-var");
      lab.setAttribute("x", x); lab.setAttribute("y", y);
      lab.textContent = s.n;
      groups[s.i].appendChild(lab);
    }
  }
  const head = document.createElementNS(NS, "line");
  head.setAttribute("class", "w-head");
  head.setAttribute("x1", 0); head.setAttribute("y1", -(R_IN - 2)); head.setAttribute("x2", 0); head.setAttribute("y2", -(R_OUT + 12));
  head.id = "wheelHead";
  svg.appendChild(head);
  const c = document.createElementNS(NS, "g");
  c.setAttribute("class", "w-center");
  c.setAttribute("tabindex", "0");
  c.setAttribute("role", "button");
  const playing = api.isPlaying();
  c.setAttribute("aria-label", playing ? "Stop" : "Play");
  c.innerHTML = `<circle r="${R_IN - 6}"></circle>` + (playing
    ? `<rect x="-9" y="-9" width="18" height="18" rx="3" class="w-stop"></rect>`
    : `<path d="M-7 -11 L12 0 L-7 11 Z" class="w-play"></path>`);
  const toggle = () => (api.isPlaying() ? api.stop() : api.play());
  c.addEventListener("click", toggle);
  c.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
  svg.appendChild(c);
}

function thumb(loop) {
  return `<svg viewBox="-170 -170 340 340" aria-hidden="true">` + segs(loop).map((s) =>
    `<path d="${s.d}" fill="${s.on || s.raw ? s.color : "#1b3038"}" opacity="${(s.mute ? 0.3 : 1) * (s.raw ? 0.35 : 1)}"></path>`).join("") + `</svg>`;
}

const copyRing = (r) => (isRaw(r) || r.comment ? { ...r } : { ...r, steps: r.steps.slice(), n: r.n.slice(), vel: r.vel.slice() });

// move a loop in the chain and keep it selected
function reorder(from, to) {
  if (locked || !moveLoop(model, from, to)) return;
  sel = to;
  commit();
  const b = document.querySelector(`#wheelChain .w-loop[data-i="${to}"]`);
  if (b) b.focus();
}

function drawChain() {
  const ch = $("wheelChain");
  const canMove = !locked && model.loops.length > 1;
  ch.innerHTML = model.loops.map((l, i) =>
    (i ? `<span class="w-arrow" aria-hidden="true">→</span>` : "") +
    `<button type="button" class="w-loop" data-i="${i}" aria-pressed="${i === sel}"${canMove ? ` draggable="true" aria-keyshortcuts="Alt+ArrowLeft Alt+ArrowRight" title="Drag to move it in the chain (or Alt + ← / →)"` : ""} aria-label="Loop ${l.name}, plays ${l.repeat} times, number ${i + 1} in the chain">${thumb(l)}<span>${l.name} ×${l.repeat}</span></button>`
  ).join("") + (!locked && model.loops.length < MAX_LOOPS
    ? `<button type="button" class="w-loop w-add" id="wheelAddLoop" title="Add a loop (starts as a copy of this one)"><span class="plus">+</span><span>Add loop</span></button>` : "");
  ch.querySelectorAll(".w-loop[data-i]").forEach((b) => {
    const i = +b.dataset.i;
    b.onclick = () => { sel = i; closePop(); render(); };
    if (!canMove) return;
    b.addEventListener("keydown", (e) => {
      if (!e.altKey || (e.key !== "ArrowLeft" && e.key !== "ArrowRight")) return;
      e.preventDefault();
      reorder(i, e.key === "ArrowLeft" ? i - 1 : i + 1);
    });
    b.addEventListener("dragstart", (e) => { e.dataTransfer.setData("text/x-tidalsteps-loop", String(i)); e.dataTransfer.effectAllowed = "move"; b.classList.add("dragging"); });
    b.addEventListener("dragend", () => { b.classList.remove("dragging"); ch.querySelectorAll(".drop").forEach((x) => x.classList.remove("drop")); });
    b.addEventListener("dragover", (e) => { if (e.dataTransfer.types.includes("text/x-tidalsteps-loop")) { e.preventDefault(); b.classList.add("drop"); } });
    b.addEventListener("dragleave", () => b.classList.remove("drop"));
    b.addEventListener("drop", (e) => {
      e.preventDefault();
      b.classList.remove("drop");
      const from = +e.dataTransfer.getData("text/x-tidalsteps-loop");
      if (Number.isInteger(from)) reorder(from, i);
    });
  });
  const add = $("wheelAddLoop");
  if (add) add.onclick = () => {
    const src = model.loops[sel];
    const name = "ABCDEF".split("").find((n) => !model.loops.some((l) => l.name === n));
    model.loops.splice(sel + 1, 0, { name, repeat: 2, rings: src.rings.map(copyRing) });
    sel++;
    closePop();
    commit();
  };
}

/* ---- slice panel (long-press): volume and sample variation of one hit ---- */
function variations(name) {
  if (myCounts.has(name)) return myCounts.get(name);
  const c = api && api.soundCount ? api.soundCount(name) : null;
  return Number.isInteger(c) && c > 0 ? c : null;
}

function openPop(i, j) {
  if (locked) return;
  pop = { i, j };
  drawWheel();
  drawPop();
  const first = $("wheelPop").querySelector("input, button:not([data-close])");
  if (first) first.focus();
}

function closePop(refocus) {
  if (!pop) return;
  const { i, j } = pop;
  pop = null;
  $("wheelPop").classList.add("hidden");
  if (model) drawWheel();
  if (refocus) { const el = segEls[i] && segEls[i][j]; if (el) el.focus(); }
}

function drawPop() {
  const box = $("wheelPop");
  const ring = pop && model.loops[sel] && model.loops[sel].rings[pop.i];
  if (!ring || isRaw(ring) || ring.comment || pop.j >= ring.steps.length) { pop = null; box.classList.add("hidden"); return; }
  const { j } = pop, on = !!ring.steps[j], vel = ring.vel[j], n = ring.n[j], count = variations(ring.s);
  const token = n ? `${ring.s}:${n}` : ring.s;
  box.innerHTML = `
    <div class="w-pop-head"><b>${esc(ring.s)}</b><span>slice ${j + 1} of ${ring.steps.length}</span><button type="button" class="w-icon" data-close aria-label="Close">×</button></div>
    <label class="w-pop-row">Volume <input type="range" id="wheelPopVel" min="0.05" max="1" step="0.05" value="${vel}" aria-describedby="wheelPopCode"><output id="wheelPopVelOut">${Math.round(vel * 100)}%</output></label>
    <div class="w-pop-row">Sample
      <span class="w-stepper"><button type="button" id="wheelPopVarDown" aria-label="Previous sample"${n <= 0 ? " disabled" : ""}>−</button><output>${n}</output><button type="button" id="wheelPopVarUp" aria-label="Next sample"${(count && n >= count - 1) || n >= MAX_VARIATION ? " disabled" : ""}>+</button></span>
      <span class="w-unit">${count === 1 ? "this sound has one sample" : count ? `of ${count} (0–${count - 1})` : ""}</span></div>
    <div class="w-pop-row"><button type="button" class="btn ghost small" id="wheelPopHit">${on ? "Remove this hit" : "Add a hit here"}</button></div>
    <p class="w-pop-code" id="wheelPopCode">${on ? `In the code: <code>${esc(token)}</code>${vel !== 1 ? `, velocity <code>${num(vel)}</code>` : ""}` : "No hit on this slice yet: changing volume or sample adds one."}</p>`;
  box.classList.remove("hidden");
  // place it next to the slice
  const el = segEls[pop.i] && segEls[pop.i][j], stage = box.parentElement;
  if (el && stage) {
    const sr = stage.getBoundingClientRect(), er = el.getBoundingClientRect();
    const w = box.offsetWidth, h = box.offsetHeight;
    let x = er.left + er.width / 2 - sr.left - w / 2, y = er.bottom - sr.top + 8;
    if (y + h > sr.height) y = er.top - sr.top - h - 8;
    box.style.left = Math.max(4, Math.min(sr.width - w - 4, x)) + "px";
    box.style.top = Math.max(4, y) + "px";
  }
  const set = (fn) => {
    const r = model.loops[sel].rings[pop.i];
    fn(r);
    r.steps[pop.j] = r.steps[pop.j] || 1;
    commit();
  };
  const velIn = $("wheelPopVel");
  velIn.oninput = () => { $("wheelPopVelOut").textContent = Math.round(+velIn.value * 100) + "%"; };
  velIn.onchange = () => { set((r) => { r.vel[pop.j] = +(+velIn.value).toFixed(2); }); $("wheelPopVel").focus(); };
  $("wheelPopVarDown").onclick = () => { set((r) => { r.n[pop.j] = Math.max(0, r.n[pop.j] - 1); }); $("wheelPopVarDown").focus(); };
  $("wheelPopVarUp").onclick = () => { set((r) => { r.n[pop.j] = Math.min(count ? count - 1 : MAX_VARIATION, r.n[pop.j] + 1); }); $("wheelPopVarUp").focus(); };
  $("wheelPopHit").onclick = () => {
    const r = model.loops[sel].rings[pop.i];
    r.steps[pop.j] = r.steps[pop.j] ? 0 : 1;
    commit();
    $("wheelPopHit").focus();
  };
  box.querySelector("[data-close]").onclick = () => closePop(true);
}

function soundOptions(current) {
  const builtIn = SOUNDS.filter((g) => !/synth/i.test(g.group));
  let html = "";
  if (myNames.length) html += `<optgroup label="My sounds">${myNames.map((n) => `<option value="${esc(n)}"${n === current ? " selected" : ""}>${esc(n)}</option>`).join("")}</optgroup>`;
  for (const g of builtIn) html += `<optgroup label="${esc(g.group)}">${g.items.map((n) => `<option value="${esc(n)}"${n === current ? " selected" : ""}>${esc(n)}</option>`).join("")}</optgroup>`;
  const all = myNames.concat(...builtIn.map((g) => g.items));
  if (!all.includes(current)) html = `<option value="${esc(current)}" selected>${esc(current)}</option>` + html;
  return html;
}

function drawSide() {
  const loop = model.loops[sel];
  $("wheelBpm").textContent = Math.round(model.bpm);
  $("wheelLoopName").textContent = `Loop ${loop.name}`;
  $("wheelRep").textContent = `×${loop.repeat}`;
  $("wheelLocked").classList.toggle("hidden", !locked);
  $("wheelEdit").classList.toggle("hidden", locked);
  const box = $("wheelRings");
  const count = drawn(loop).length;
  box.innerHTML = loop.rings.map((r, i) => {
    if (r.comment) return "";
    const tail = `
      <button type="button" class="w-icon" data-mute="${i}" aria-pressed="${r.mute}" title="${r.mute ? "Unmute" : "Mute"}">M</button>
      <button type="button" class="w-icon" data-rm="${i}" title="Remove ring"${count < 2 ? " disabled" : ""}>×</button>`;
    const sw = `<span class="w-swatch" style="background:${ringColor(loop, i)}"></span>`;
    if (isRaw(r)) return `
    <div class="w-ring w-ring-raw">${sw}
      <code class="w-raw-code" title="Locked ring: the wheel can't draw this code, but it still plays. Edit it in the code.\n${esc(r.raw)}">🔒 ${esc(r.raw)}</code>${tail}
    </div>`;
    return `
    <div class="w-ring">${sw}
      <select id="wheel-ring-${i}" data-i="${i}" aria-label="Sound for ring ${i + 1}">${soundOptions(r.s)}</select>
      <span class="w-stepper" title="Slices"><button type="button" data-i="${i}" data-d="-1" aria-label="Fewer slices">−</button><output>${r.steps.length}</output><button type="button" data-i="${i}" data-d="1" aria-label="More slices">+</button></span>
      <button type="button" class="w-icon" data-euclid="${i}" title="Spread the hits evenly (Euclid). Press again to turn the pattern." aria-label="Spread the hits evenly">∴</button>${tail}
    </div>`;
  }).join("");
  box.querySelectorAll("select").forEach((s) => (s.onchange = () => { loop.rings[+s.dataset.i].s = s.value; commit(); }));
  box.querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => {
    const r = loop.rings[+b.dataset.i], n = Math.max(1, Math.min(MAX_STEPS, r.steps.length + +b.dataset.d));
    if (n !== r.steps.length) { resizeRing(r, n); closePop(); commit(); }
  }));
  box.querySelectorAll("[data-euclid]").forEach((b) => (b.onclick = () => {
    const r = loop.rings[+b.dataset.euclid];
    r.steps = spread(r.steps);
    commit();
    const again = document.querySelector(`#wheelRings [data-euclid="${b.dataset.euclid}"]`);
    if (again) again.focus();
  }));
  box.querySelectorAll("[data-mute]").forEach((b) => (b.onclick = () => { const r = loop.rings[+b.dataset.mute]; r.mute = !r.mute; commit(); }));
  box.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { loop.rings.splice(+b.dataset.rm, 1); closePop(); commit(); }));
  $("wheelAddRing").disabled = count >= MAX_RINGS;
  $("wheelRemoveLoop").disabled = model.loops.length < 2;
}

function render() {
  if (!model) return;
  sel = Math.min(sel, model.loops.length - 1);
  drawWheel();
  drawChain();
  drawSide();
  if (pop) drawPop();
}

function frame() {
  raf = requestAnimationFrame(frame);
  if (!model || $("wheelPanel").classList.contains("hidden")) return;
  const head = $("wheelHead");
  const playing = api.isPlaying();
  let sounding = -1, frac = 0;
  if (playing) {
    const c = api.cycle();
    frac = c - Math.floor(c);
    sounding = loopAt(model, c);
  }
  if (head) head.setAttribute("transform", `rotate(${(frac * 360).toFixed(2)})`);
  document.querySelectorAll("#wheelChain .w-loop[data-i]").forEach((b) => b.classList.toggle("sounding", +b.dataset.i === sounding));
  const loop = model.loops[sel];
  segEls.forEach((row, i) => {
    const r = loop.rings[i];
    if (!r || isRaw(r)) { if (row[0]) row[0].classList.toggle("now", sounding === sel && !(r && r.mute)); return; }
    const cur = Math.floor(frac * row.length);
    row.forEach((el, j) => el.classList.toggle("now", sounding === sel && j === cur && !r.mute));
  });
}

// the code in the editor changed (typing, undo, reset, mode switch)
function codeChanged(code) {
  const m = parse(code);
  if (m) { model = m; locked = false; }
  else { locked = true; if (!model) model = defaultModel(); }
  if (locked) closePop();
  render();
}

async function refreshMySounds() {
  try {
    const list = await MySounds.list();
    myNames = list.map((e) => e.name);
    myCounts = new Map(list.map((e) => [e.name, e.files.length]));
  } catch { myNames = []; myCounts = new Map(); }
  // In the Mac app, the open project's sounds count as "my sounds" too.
  const proj = api && api.projectSounds ? api.projectSounds() : [];
  myNames = [...new Set([...proj, ...myNames])];
  if (model) drawSide();
}

function mount(a) {
  api = a;
  $("wheelBpmDown").onclick = () => { if (!locked && model.bpm > 40) { model.bpm = Math.max(40, Math.round(model.bpm) - 2); commit(); } };
  $("wheelBpmUp").onclick = () => { if (!locked && model.bpm < 220) { model.bpm = Math.min(220, Math.round(model.bpm) + 2); commit(); } };
  $("wheelRepDown").onclick = () => { const l = model.loops[sel]; if (!locked && l.repeat > 1) { l.repeat--; commit(); } };
  $("wheelRepUp").onclick = () => { const l = model.loops[sel]; if (!locked && l.repeat < 16) { l.repeat++; commit(); } };
  $("wheelAddRing").onclick = () => {
    const l = model.loops[sel];
    if (locked || l.rings.length >= MAX_RINGS) return;
    const pick = ["bd", "sd", "hh", "cp", "oh", "arpy"].find((k) => !l.rings.some((r) => r.s === k)) || "hh";
    l.rings.push(makeRing(pick, new Array(8).fill(0)));
    commit();
  };
  $("wheelRemoveLoop").onclick = () => {
    if (locked || model.loops.length < 2) return;
    model.loops.splice(sel, 1);
    sel = Math.max(0, sel - 1);
    closePop();
    commit();
  };
  // close the slice panel with Esc or a click outside it
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && pop) { e.preventDefault(); closePop(true); } });
  document.addEventListener("pointerdown", (e) => {
    if (!pop) return;
    if ($("wheelPop").contains(e.target) || (e.target.closest && e.target.closest("#wheelSvg .w-seg"))) return;
    closePop();
  });
  refreshMySounds();
  if (!raf) frame();
}

export const LoopWheel = { ...Model, mount, codeChanged, refreshMySounds, playStateChanged: () => model && drawWheel() };
