/*
 * TidalSteps — app logic
 * Audio is made by Strudel (@strudel/web, loaded from vendor/ as a plain script),
 * the official JavaScript port of TidalCycles.
 */
import { LESSONS, GLOSSARY, SOUNDS, lessonIndex } from "./lessons.js";
import { DEMO_PACK } from "./demopack.js";
import { toTidal, stripComments } from "./tidal.js";
import { SuperDirt } from "./superdirt.js";
import { AudioOut } from "./audio.js";
import { MySounds } from "./mysounds.js";
import { CodeDoctor } from "./doctor.js";
import { LoopWheel } from "./wheel.js";
import { downloadBackup, readBackup, mergeLessons } from "./backup.js";

const $ = (id) => document.getElementById(id);
const STORE_KEY = "tidalsteps.v1";

const PLAY_DEFAULT = `// Free play! Change anything, press Play, have fun.
setcpm(120/4)

$: s("bd*4")
$: s("~ cp").room(0.3)
$: s("hh*8").gain(0.4)
$: n("0 2 4 <7 9>").scale("A:minor pentatonic").s("triangle").delay(0.3)`;

/* ---------------- state ---------------- */
const saved = load();
const state = {
  mode: "learn",
  lesson: lessonIndex(saved),
  done: saved.done || {},
  codes: saved.codes || {},
  play: saved.play || PLAY_DEFAULT,
  wheel: saved.wheel || null, // Loop Wheel code
  output: saved.output === "superdirt" ? "superdirt" : "browser", // where the sound comes out
  hintsShown: 0,
  playing: false,
  pattern: null,
  patternCode: null,
};

// In the Mac app, Free play code lives in a project folder on disk (see "projects" below).
const APP = window.tidalstepsApp && window.tidalstepsApp.projects ? window.tidalstepsApp : null;
const P = APP && APP.projects;
const proj = { name: null, saved: null, saving: Promise.resolve(), sounds: {} };

function load() {
  try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch { return {}; }
}
function save() {
  localStorage.setItem(STORE_KEY, JSON.stringify({
    lesson: state.lesson, lessonId: LESSONS[state.lesson].id, done: state.done, codes: state.codes, play: state.play, wheel: state.wheel, output: state.output,
  }));
  projectSave();
}

/* ---------------- audio engine ---------------- */
let repl = null;
const ready = window.initStrudel({
  // Only the bundled demo pack plus the learner's own sounds: no internet needed.
  prebake: () => DEMO_PACK.load().then(() => MySounds.registerAll()),
  onEvalError: (e) => { lastError = e; },
}).then((r) => {
  repl = r;
  AudioOut.init().catch((e) => console.warn("audio out", e));
  setStatus("ready", "Ready");
  return r;
}).catch((e) => {
  console.error(e);
  setStatus("", "Sound engine failed to load — try reloading the page");
});

function setStatus(cls, text) {
  const el = $("engineStatus");
  el.className = "status " + cls;
  el.querySelector(".label").textContent = text;
}

let lastError = null;
let evalFailed = false; // while true, the previous (working) pattern keeps playing and the code error stays on screen
async function play() {
  const code = editor.value;
  if (!code.trim()) return;
  hideMessage();
  $("playBtn").disabled = true;
  try {
    await ready;
    if (!repl) return;
    if (state.output === "superdirt" && !(await ensureDirt())) return;
    AudioOut.attach(); // make sure the master fader / limiter / meter are in the chain
    const pat = await evalCode(code, true);
    evalFailed = !pat;
    if (!pat) { showProblem(lastError || new Error("unknown")); return; }
    state.pattern = pat;
    state.patternCode = code;
    state.playing = true;
    resetRows();
    updatePlayButton();
    showWarnings(code, pat);
    if (state.mode === "play") projectSnapshot(code);
  } catch (e) {
    showProblem(e);
  } finally {
    $("playBtn").disabled = false;
  }
}

function stop() {
  if (repl) repl.stop();
  state.playing = false;
  updatePlayButton();
}

function updatePlayButton() {
  $("playBtn").querySelector(".txt").textContent = state.playing ? "Update" : "Play";
  $("playBtn").querySelector(".ico").textContent = state.playing ? "⟳" : "▶";
  if (repl) setStatus(state.playing ? "playing" : "ready", state.playing ? "Playing" : "Ready");
  LoopWheel.playStateChanged();
}

// Evaluate code and (if start) play it — in the browser, or through SuperDirt.
async function evalCode(code, start) {
  lastError = null;
  const toDirt = state.output === "superdirt";
  const pat = await repl.evaluate(code, start && !toDirt);
  if (pat && start && toDirt) await repl.setPattern(SuperDirt.route(pat), true);
  return pat;
}

async function ensureDirt() {
  try {
    await SuperDirt.connect();
    return true;
  } catch {
    showError(new Error("superdirt-offline"));
    return false;
  }
}

// Evaluate code without starting playback (used by "Check my code").
async function patternFor(code) {
  if (state.pattern && state.patternCode === code) return state.pattern;
  await ready;
  const pat = await evalCode(code, state.playing);
  if (!pat) throw lastError || new Error("unknown");
  state.pattern = pat;
  state.patternCode = code;
  resetRows();
  return pat;
}

// Strudel reports evaluation errors to the console and through its logger.
document.addEventListener("strudel.log", (e) => {
  const d = e.detail || {};
  const msg = String(d.message || "");
  if (/\[eval\] error/.test(msg)) lastError = new Error(msg.replace(/^\[eval\] error:\s*/, ""));
  const nf = /sound (\S+) not found/i.exec(msg);
  if (nf && !evalFailed && !shownNotFound.has(nf[1])) { shownNotFound.add(nf[1]); showProblem(new Error(`sound ${nf[1]} not found`)); }
});

/* ---------------- friendly error messages ---------------- */
function friendly(err) {
  const m = String((err && err.message) || err);
  let x;
  if (m === "superdirt-offline") return APP
    ? `I can't reach SuperDirt. Is SuperCollider open and running <code>SuperDirt.start</code>? <button class="link-btn" data-open-dirt-help>Show me how</button> — or switch <b>Sound</b> back to <b>Browser</b>.`
    : `I can't reach SuperDirt. Is SuperCollider running <code>SuperDirt.start</code>, and is <code>npx @strudel/osc</code> open in a Terminal? <button class="link-btn" data-open-dirt-help>Show me how</button> — or switch <b>Sound</b> back to <b>Browser</b>.`;
  if ((x = /sound (\S+) not found/i.exec(m))) return `There's no sound called <b>“${esc(x[1].replace(/:.*$/, ""))}”</b>. Check the spelling, or pick a name from the Sound library.`;
  if ((x = /(\w+) is not defined/.exec(m))) return `I don't know the word <b>“${esc(x[1])}”</b>. Check the spelling — capital and small letters matter.`;
  if ((x = /([\w.]+) is not a function/.exec(m))) return `<b>“${esc(x[1].split(".").pop())}”</b> can't be used like that. Check the spelling, and that there's a dot <code>.</code> in front of it.`;
  if (/Unexpected token|Unterminated|Unexpected end|missing \)|Unexpected character|Unexpected string|Unexpected number/i.test(m)) return `Some punctuation is off. Check that every <code>(</code> has a <code>)</code>, every <code>"</code> has a closing <code>"</code>, and there's a dot between instructions.`;
  if (/\[mini\]|parse error|Expected /.test(m)) return `Something inside the quotes doesn't make sense. Check that every <code>[</code> has a <code>]</code>, every <code>&lt;</code> has a <code>&gt;</code>, and every <code>(</code> has a <code>)</code>.`;
  if (/no code/.test(m)) return `The editor is empty — type something to play!`;
  return `Something went wrong: <code>${esc(m)}</code>`;
}

function showError(err) {
  const el = $("message");
  el.className = "message error";
  el.innerHTML = "😕 " + friendly(err) + (evalFailed && state.playing ? ` <span class="sub">(Your last working version keeps playing until you fix it.)</span>` : "");
}
/* ---------------- code doctor: hints to fix the code ---------------- */
const shownNotFound = new Set(); // don't repeat the same "sound not found" every cycle
let doctorHints = [];
let errLine = -1;

function doctorCtx(extra = {}) {
  const P = window.Pattern && window.Pattern.prototype;
  const methods = new Set(P ? Object.getOwnPropertyNames(P) : []);
  const functions = new Set([...methods, ...Object.keys(window).filter((k) => typeof window[k] === "function"),
    // only defined while code runs
    "rev", "setcpm", "setcps", "setCpm", "setCps", "all", "each", "hush", "samples"]);
  const sounds = new Set(Object.keys((window.soundMap && window.soundMap.get()) || {}));
  const preferredSounds = SOUNDS.flatMap((g) => g.items);
  return { methods, functions, sounds, preferredSounds, ...extra };
}

// An error happened: explain it, and add the doctor's hints underneath.
function showProblem(err) {
  showError(err);
  if (String(err && err.message) === "superdirt-offline") return;
  let hints = [];
  try { hints = CodeDoctor.diagnose(editor.value, doctorCtx({ error: err })); } catch (e) { console.warn(e); }
  const pos = /\((\d+):\d+\)/.exec(String(err && err.message));
  errLine = hints.length && hints[0].line >= 0 ? hints[0].line : pos ? +pos[1] - 1 : -1;
  refreshEditor();
  // for these, the general error text would only confuse: the hint says it all
  if (hints[0] && ["tidal-syntax", "curly-quotes"].includes(hints[0].id)) $("message").innerHTML = "😕 This code needs a small change before it can play.";
  renderHints(hints, "error");
}

// The code runs, but maybe not the way the learner meant.
const WARNINGS = ["only-last-plays", "unknown-sound", "notes-in-s", "silent", "silent-gain", "decimal-comma"];
function showWarnings(code, pat) {
  errLine = -1;
  shownNotFound.clear();
  let hints = [];
  try { hints = CodeDoctor.diagnose(code, doctorCtx({ pattern: pat })).filter((h) => WARNINGS.includes(h.id)); } catch (e) { console.warn(e); }
  if (!hints.length) { refreshEditor(); return; }
  errLine = hints[0].line;
  refreshEditor();
  const el = $("message");
  el.className = "message info";
  el.innerHTML = "🤔 Your code plays, but have a look:";
  renderHints(hints, "info");
}

function renderHints(hints, kind) {
  doctorHints = hints;
  if (!hints.length) return;
  const items = hints.slice(0, 3).map((h, i) =>
    `<li>${h.html}${h.fix ? ` <button class="btn small fix-btn" data-fix="${i}">🔧 Fix it</button>` : ""}</li>`).join("");
  $("message").insertAdjacentHTML("beforeend",
    `<div class="doctor ${kind}"><div class="doctor-title">🩺 How to fix it</div><ul>${items}</ul></div>`);
}

function applyFix(i) {
  const h = doctorHints[i];
  if (!h || !h.fix) return;
  editor.focus();
  editor.select();
  // insertText keeps the change in the undo history (Ctrl/⌘ + Z)
  if (!document.execCommand("insertText", false, h.fix)) { editor.value = h.fix; editor.dispatchEvent(new Event("input")); }
  refreshEditor();
  toast("🔧 Fixed! Ctrl/⌘ + Z to undo");
  play();
}

// "Help me fix it" button: look at the code even when no error was shown.
async function helpMe() {
  const code = editor.value;
  hideMessage();
  let err = null, pat = null;
  if (code.trim()) {
    try { pat = await patternFor(code); } catch (e) { err = e; }
  }
  if (err) { showProblem(err); return; }
  let hints = [];
  try { hints = CodeDoctor.diagnose(code, doctorCtx({ pattern: pat })); } catch (e) { console.warn(e); }
  errLine = hints.length ? hints[0].line : -1;
  refreshEditor();
  const el = $("message");
  if (hints.length) {
    el.className = "message info";
    el.innerHTML = "Here's what I noticed:";
    renderHints(hints, "info");
  } else {
    el.className = "message info";
    el.innerHTML = `🩺 I can't spot a mistake. Some things to check:
      <ul class="checklist">
        <li>Did you press <b>▶ Play</b> (or <b>Update</b>) after changing the code?</li>
        <li>Is your computer's volume up, and is the right speaker or headphone selected?</li>
        <li>Is <b>Sound</b> set to <b>Browser</b>? In SuperDirt mode, SuperCollider must be running.</li>
        <li>Still stuck? Press <b>↺ Reset code</b> to get the example back, then change one thing at a time.</li>
      </ul>`;
  }
}

function showInfo(html) {
  const el = $("message");
  el.className = "message info";
  el.innerHTML = html;
}
function hideMessage() { $("message").className = "message hidden"; }

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/* ---------------- editor ---------------- */
const editor = $("code");

function highlight(code) {
  // highlight line by line, so a problem line can be marked
  return code.split("\n").map((line, i) => {
    const h = highlightLine(line);
    return i === errLine ? `<span class="err-line">${h || " "}</span>` : h;
  }).join("\n") + "\n";
}

function highlightLine(code) {
  const re = /(\/\/.*)|("[^"]*"?|'[^']*'?|`[^`]*`?)|(\$:|_\$:)|(\b\d*\.?\d+\b)|([A-Za-z_]\w*)(?=\s*\()/g;
  let out = "", last = 0, m;
  while ((m = re.exec(code))) {
    out += esc(code.slice(last, m.index));
    if (m[1]) out += `<span class="tk-com">${esc(m[1])}</span>`;
    else if (m[2]) out += `<span class="tk-str">${esc(m[2]).replace(/([\[\]~*?|,!@]|&lt;|&gt;|\(|\))/g, '<span class="tk-mini">$1</span>')}</span>`;
    else if (m[3]) out += `<span class="tk-op">${m[3]}</span>`;
    else if (m[4]) out += `<span class="tk-num">${m[4]}</span>`;
    else if (m[5]) out += `<span class="tk-fn">${m[5]}</span>`;
    last = re.lastIndex;
  }
  out += esc(code.slice(last));
  return out;
}

function refreshEditor() {
  $("highlight").innerHTML = highlight(editor.value);
  editor.style.height = "auto";
  editor.style.height = Math.max(150, editor.scrollHeight) + "px";
}

function setCode(code) {
  editor.value = code;
  refreshEditor();
  updateTidal();
}

// The Loop Wheel shows in wheel mode, and in lessons that start on the wheel.
const wheelOn = () => state.mode === "wheel" || (state.mode === "learn" && !!LESSONS[state.lesson].wheel);

let saveTimer;
editor.addEventListener("input", () => {
  errLine = -1;
  refreshEditor();
  if (wheelOn()) LoopWheel.codeChanged(editor.value);
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    if (state.mode === "learn") state.codes[LESSONS[state.lesson].id] = editor.value;
    else if (state.mode === "wheel") state.wheel = editor.value;
    else state.play = editor.value;
    save();
    updateTidal();
  }, 300);
});

editor.addEventListener("keydown", (e) => {
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key === "Enter") { e.preventDefault(); play(); }
  else if (mod && e.key === ".") { e.preventDefault(); stop(); }
  else if (e.key === "Tab" && !e.shiftKey) {
    e.preventDefault();
    document.execCommand("insertText", false, "  ");
  }
});
window.addEventListener("resize", refreshEditor);
document.addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === ".") { e.preventDefault(); stop(); }
});

$("playBtn").onclick = play;
$("helpBtn").onclick = helpMe;
$("message").addEventListener("click", (e) => {
  const b = e.target.closest("[data-fix]");
  if (b) applyFix(+b.dataset.fix);
});
$("stopBtn").onclick = stop;
$("resetCodeBtn").onclick = () => {
  const code = state.mode === "learn" ? LESSONS[state.lesson].code : state.mode === "wheel" ? LoopWheel.defaultCode() : PLAY_DEFAULT;
  setCode(code);
  if (state.mode === "learn") delete state.codes[LESSONS[state.lesson].id];
  else if (state.mode === "wheel") state.wheel = code;
  else state.play = code;
  if (wheelOn()) LoopWheel.codeChanged(code);
  save();
  if (state.playing) play();
};

// Lessons that start on the wheel keep the code folded away until you open it.
function foldCode(folded) {
  $("editorWrap").classList.toggle("folded", folded);
  const b = $("codeToggleBtn");
  b.textContent = folded ? "{ } Show the code" : "Hide the code";
  b.setAttribute("aria-expanded", String(!folded));
  if (!folded) refreshEditor();
}
$("codeToggleBtn").onclick = () => foldCode(!$("editorWrap").classList.contains("folded"));

/* ---------------- visualiser ---------------- */
const canvas = $("viz");
const ctx2d = canvas.getContext("2d");
let rows = new Map();
const resetRows = () => { rows = new Map(); };
const PALETTE = ["#16c2a8", "#f5b14c", "#6fc3ff", "#ff8fb3", "#a7e86b", "#c79bff", "#ff9f6b", "#5fd3d3", "#e6e36b", "#ff6b6b"];

function labelOf(v) {
  if (v == null || typeof v !== "object") return String(v);
  if (v.note !== undefined) return `${v.note}${v.s ? " · " + v.s : ""}`;
  if (v.s) return v.s + (v.n ? ":" + v.n : "");
  if (v.n !== undefined) return "n " + v.n;
  return "?";
}
function rowKey(v) {
  if (v && typeof v === "object") {
    if (v.note !== undefined) return "note:" + (v.s || "");
    if (v.s) return v.s;
  }
  return "other";
}
function rowName(key) { return key.startsWith("note:") ? "♪ " + (key.slice(5) || "notes") : key; }

function draw() {
  requestAnimationFrame(draw);
  const dpr = window.devicePixelRatio || 1;
  const W = canvas.clientWidth;
  const labelW = 78;
  let haps = [];
  let cyc = 0;
  if (state.pattern) {
    try {
      cyc = state.playing && repl ? repl.scheduler.now() : 0;
      const c0 = Math.floor(cyc);
      haps = state.pattern.queryArc(c0, c0 + 1).filter((h) => h.whole && h.hasOnset());
      for (const h of haps) {
        const k = rowKey(h.value);
        if (!rows.has(k) && rows.size < 10) rows.set(k, rows.size);
      }
    } catch { haps = []; }
  }
  const rowH = 24;
  const H = Math.max(110, rows.size * rowH + 28);
  if (canvas.width !== W * dpr || canvas.height !== H * dpr) {
    canvas.width = W * dpr; canvas.height = H * dpr; canvas.style.height = H + "px";
  }
  const g = ctx2d;
  g.setTransform(dpr, 0, 0, dpr, 0, 0);
  g.clearRect(0, 0, W, H);
  const gx = labelW, gw = W - labelW - 10, top = 8;

  // beat grid (quarters)
  g.strokeStyle = "rgba(255,255,255,0.07)";
  g.lineWidth = 1;
  for (let i = 0; i <= 4; i++) {
    const x = gx + (gw * i) / 4;
    g.beginPath(); g.moveTo(x, top); g.lineTo(x, H - 18); g.stroke();
  }
  g.fillStyle = "#6b8a91";
  g.font = "11px system-ui";
  g.fillText("start of cycle", gx, H - 5);
  g.textAlign = "right"; g.fillText("end", gx + gw, H - 5); g.textAlign = "left";

  if (!state.pattern) {
    g.fillStyle = "#8eaab0"; g.font = "14px system-ui";
    g.fillText("Press ▶ Play to see your pattern here", gx, H / 2);
    return;
  }

  // row labels
  g.font = "12px ui-monospace, Menlo, monospace";
  for (const [k, i] of rows) {
    g.fillStyle = PALETTE[i % PALETTE.length];
    g.fillText(rowName(k).slice(0, 10), 6, top + i * rowH + 16);
  }

  const c0 = Math.floor(cyc);
  for (const h of haps) {
    const i = rows.get(rowKey(h.value));
    if (i === undefined) continue;
    const b = h.whole.begin.valueOf() - c0, e = h.whole.end.valueOf() - c0;
    const x = gx + b * gw, w = Math.max(3, (e - b) * gw - 2);
    const y = top + i * rowH + 2;
    const active = state.playing && cyc - c0 >= b && cyc - c0 < e;
    const col = PALETTE[i % PALETTE.length];
    g.globalAlpha = active ? 1 : 0.45;
    if (active) { g.shadowColor = col; g.shadowBlur = 14; }
    g.fillStyle = col;
    roundRect(g, x, y, w, rowH - 5, 4);
    g.shadowBlur = 0;
    g.globalAlpha = 1;
    if (w > 34) {
      g.fillStyle = "#071a1f";
      g.font = "11px ui-monospace, Menlo, monospace";
      g.fillText(labelOf(h.value).slice(0, Math.floor(w / 7)), x + 4, y + 13);
    }
  }

  if (state.playing) {
    const px = gx + (cyc - c0) * gw;
    g.strokeStyle = "#fff"; g.lineWidth = 2;
    g.beginPath(); g.moveTo(px, top - 2); g.lineTo(px, H - 18); g.stroke();
    g.fillStyle = "#8eaab0"; g.font = "11px system-ui"; g.textAlign = "right";
    g.fillText("cycle " + (c0 + 1), W - 10, H - 5 - 12); g.textAlign = "left";
  }
}
function roundRect(g, x, y, w, h, r) {
  g.beginPath();
  g.moveTo(x + r, y); g.arcTo(x + w, y, x + w, y + h, r); g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r); g.arcTo(x, y, x + w, y, r); g.closePath(); g.fill();
}
requestAnimationFrame(draw);

/* ---------------- lessons ---------------- */
function renderNav() {
  const nav = $("lessonNav");
  nav.innerHTML = "";
  let chapter = null;
  LESSONS.forEach((l, i) => {
    if (l.chapter !== chapter) {
      chapter = l.chapter;
      const h = document.createElement("div");
      h.className = "chapter"; h.textContent = chapter;
      nav.appendChild(h);
    }
    const b = document.createElement("button");
    b.className = "lesson-link" + (state.done[l.id] ? " done" : "") + (state.mode === "learn" && i === state.lesson ? " active" : "");
    b.innerHTML = `<span class="num">${state.done[l.id] ? "✓" : i + 1}</span><span>${esc(l.title)}</span>`;
    b.onclick = () => { setMode("learn"); openLesson(i); $("sidebar").classList.remove("open"); };
    nav.appendChild(b);
  });
  const n = Object.keys(state.done).filter((id) => LESSONS.some((l) => l.id === id)).length;
  $("progressText").textContent = `${n} of ${LESSONS.length} steps done`;
  $("progressFill").style.width = (100 * n) / LESSONS.length + "%";
}

function glossarize(html) {
  return html.replace(/\[\[([^\]|]+)(?:\|([^\]]+))?\]\]/g, (_, shown, term) => {
    const key = (term || shown).toLowerCase();
    const tip = GLOSSARY[key];
    return tip ? `<dfn tabindex="0" data-tip="${esc(tip)}">${shown}</dfn>` : shown;
  });
}

function openLesson(i) {
  stop();
  state.lesson = i;
  state.hintsShown = 0;
  state.pattern = null;
  const l = LESSONS[i];
  $("lessonCrumb").textContent = `${l.chapter} · Step ${i + 1} of ${LESSONS.length}`;
  $("lessonTitle").textContent = l.title;
  $("lessonBody").innerHTML = glossarize(l.body);
  $("challengeGoal").innerHTML = l.goal;
  $("hints").innerHTML = "";
  $("hintBtn").classList.toggle("hidden", !l.hints.length);
  $("feedback").className = "feedback hidden";
  $("nextBtn").classList.toggle("hidden", !state.done[l.id] || i === LESSONS.length - 1);
  $("checkBtn").textContent = l.wheel ? "Check my beat" : "Check my code";
  hideMessage();
  setCode(state.codes[l.id] ?? l.code);
  const panel = $("wheelPanel");
  panel.classList.toggle("hidden", !l.wheel);
  panel.classList.toggle("in-lesson", !!l.wheel);
  if (l.wheel) LoopWheel.codeChanged(editor.value);
  $("codeToggleBtn").classList.toggle("hidden", !l.codeHidden);
  foldCode(!!l.codeHidden);
  save();
  renderNav();
  window.scrollTo({ top: 0, behavior: "smooth" });
}

$("hintBtn").onclick = () => {
  const l = LESSONS[state.lesson];
  if (state.hintsShown >= l.hints.length) return;
  const li = document.createElement("li");
  li.innerHTML = l.hints[state.hintsShown++];
  $("hints").appendChild(li);
  if (state.hintsShown >= l.hints.length) $("hintBtn").classList.add("hidden");
};

$("checkBtn").onclick = async () => {
  const l = LESSONS[state.lesson];
  const fb = $("feedback");
  const code = editor.value;
  let result;
  try {
    const pat = await patternFor(code);
    result = l.check(makeCtx(code, pat));
  } catch (e) {
    showProblem(e);
    fb.className = "feedback notyet";
    fb.innerHTML = "Fix the problem above first, then check again.";
    return;
  }
  if (result === true) {
    const first = !state.done[l.id];
    state.done[l.id] = true;
    save(); renderNav();
    const last = state.lesson === LESSONS.length - 1;
    fb.className = "feedback good";
    fb.innerHTML = last
      ? "🎉 <b>You did it — you finished every step!</b> You now know the core of TidalCycles. Keep exploring in <b>Free play</b>, and share what you make with the Tidal community at <a href=\"https://club.tidalcycles.org\" target=\"_blank\" rel=\"noopener\">club.tidalcycles.org</a>."
      : "🎉 <b>Nailed it!</b> " + (first ? "Step complete." : "Still works!") + " Keep playing with it, or move on when you're ready.";
    $("nextBtn").classList.toggle("hidden", last);
    toast(last ? "🏆 Course complete!" : "🎉 Step complete!");
    if (!state.playing) play();
  } else {
    fb.className = "feedback notyet";
    fb.innerHTML = "Not quite yet: " + esc(result || "keep trying!");
  }
};

$("nextBtn").onclick = () => openLesson(Math.min(state.lesson + 1, LESSONS.length - 1));

function makeCtx(code, pat) {
  const events = (from = 0, to = 1) => {
    try {
      return pat.queryArc(from, to)
        .filter((h) => h.whole && h.hasOnset())
        .map((h) => ({
          value: h.value && typeof h.value === "object" ? h.value : { raw: h.value },
          begin: h.whole.begin.valueOf(),
          end: h.whole.end.valueOf(),
        }));
    } catch { return []; }
  };
  const clean = stripComments(code);
  return {
    code: clean,
    wheel: () => LoopWheel.parse(code), // the loops as the wheel sees them, or null
    events,
    sounds: (from, to) => new Set(events(from, to).map((e) => e.value.s).filter(Boolean)),
    strings: () => (clean.match(/"[^"]*"|'[^']*'|`[^`]*`/g) || []).map((s) => s.slice(1, -1)),
  };
}

function toast(text) {
  const t = $("toast");
  t.textContent = text;
  t.classList.remove("hidden");
  t.style.animation = "none"; void t.offsetWidth; t.style.animation = "";
  clearTimeout(toast.timer);
  toast.timer = setTimeout(() => t.classList.add("hidden"), 2200);
}

/* ---------------- Tidal translation panel ---------------- */
function updateTidal() {
  const code = editor.value;
  const l = LESSONS[state.lesson];
  if (state.mode === "learn" && code.trim() === l.code.trim()) {
    $("tidalCode").textContent = l.tidal;
    $("tidalNote").textContent = l.tidalNote || "This is exactly the example above, written for TidalCycles.";
    return;
  }
  const r = toTidal(code);
  $("tidalCode").textContent = r.ok ? r.code : "-- " + r.error;
  $("tidalNote").textContent = r.ok
    ? "Your code, translated automatically. Paste it into Tidal (running with SuperCollider + SuperDirt) and evaluate each line."
    : "Automatic translation only covers the things taught in these lessons.";
}
$("copyTidalBtn").onclick = () => copy($("tidalCode").textContent, "Tidal code copied!");

async function copy(text, msg) {
  try { await navigator.clipboard.writeText(text); toast(msg); }
  catch { prompt("Copy this:", text); }
}

/* ---------------- sound library ---------------- */
function renderLibrary() {
  const root = $("soundList");
  for (const grp of SOUNDS) {
    const h = document.createElement("div");
    h.className = "sound-group"; h.textContent = grp.group;
    root.appendChild(h);
    for (const name of grp.items) {
      const w = document.createElement("span");
      w.className = "sound";
      const b = document.createElement("button");
      b.textContent = name; b.title = "Listen to " + name;
      b.onclick = () => preview(name);
      const a = document.createElement("button");
      a.className = "add"; a.textContent = "+"; a.title = "Add " + name + " to your code";
      a.onclick = () => insertSound(name, grp.group.startsWith("Synths"));
      w.append(b, a);
      root.appendChild(w);
    }
  }
  const gl = $("glossaryList");
  for (const [k, v] of Object.entries(GLOSSARY)) {
    gl.insertAdjacentHTML("beforeend", `<dt>${esc(k)}</dt><dd>${esc(v)}</dd>`);
  }
}

/* ---------------- my sounds (uploads) ---------------- */
async function renderMySounds() {
  const root = $("mySoundList");
  let entries = [];
  try { entries = await MySounds.list(); } catch (e) { console.warn(e); }
  LoopWheel.refreshMySounds();
  root.innerHTML = "";
  // In the Mac app, new sounds go into the project; this list only shows sounds added the old way.
  $("mySoundsTitle").classList.toggle("hidden", !!APP && !entries.length);
  if (APP && !entries.length) return;
  if (!entries.length) {
    root.innerHTML = `<p class="empty-note">Record a sound on your phone, or use any WAV/MP3 file. You can also drop files here.</p>`;
    return;
  }
  for (const e of entries) {
    const w = document.createElement("span");
    w.className = "sound mine";
    const b = document.createElement("button");
    b.textContent = e.name;
    b.title = `Listen to ${e.name} (${e.files.length} file${e.files.length === 1 ? "" : "s"}: ${e.files.map((f, i) => `${e.name}:${i} = ${f.fileName}`).join(", ")})`;
    b.onclick = () => preview(e.name);
    const c = document.createElement("span");
    c.className = "count"; c.textContent = e.files.length > 1 ? "×" + e.files.length : "";
    const a = document.createElement("button");
    a.className = "add"; a.textContent = "+"; a.title = "Add " + e.name + " to your code";
    a.onclick = () => insertSound(e.name, false, e.files.length);
    const d = document.createElement("button");
    d.className = "del"; d.textContent = "×"; d.title = "Delete " + e.name;
    d.onclick = async () => {
      if (!confirm(`Delete your sound “${e.name}”? This removes it from this browser and can't be undone.`)) return;
      await MySounds.remove(e.name);
      renderMySounds();
      toast(`Deleted ${e.name}`);
    };
    w.append(b, c, a, d);
    root.appendChild(w);
  }
}

let pendingFiles = [];
const upDialog = $("uploadDialog");

function openUpload(files) {
  pendingFiles = [...files].filter((f) => f.type.startsWith("audio/") || /\.(wav|mp3|ogg|oga|flac|m4a|aac|aif|aiff|webm|opus)$/i.test(f.name));
  if (!pendingFiles.length) { showError(new Error("Those don't look like audio files. Try WAV, MP3, OGG, FLAC or M4A.")); return; }
  pendingFiles.sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
  $("uploadName").value = MySounds.cleanName(pendingFiles[0].name) || "mysound";
  $("uploadError").classList.add("hidden");
  $("uploadReplaceBtn").classList.add("hidden");
  renderUploadList();
  upDialog.showModal();
  $("uploadName").select();
}

function renderUploadList() {
  const name = MySounds.cleanName($("uploadName").value) || "name";
  $("uploadFiles").innerHTML = pendingFiles
    .map((f, i) => `<li><code>${esc(name)}${pendingFiles.length > 1 ? ":" + i : ""}</code><span>${esc(f.name)}</span></li>`)
    .join("");
}
$("uploadName").addEventListener("input", renderUploadList);
$("uploadName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); saveUpload(false); } });

async function saveUpload(replace) {
  const err = $("uploadError");
  err.classList.add("hidden");
  $("uploadSaveBtn").disabled = true;
  try {
    await ready;
    const entry = await MySounds.add($("uploadName").value, pendingFiles, { replace });
    upDialog.close();
    await renderMySounds();
    const ex = entry.files.length > 1 ? `s("${entry.name}:0 ${entry.name}:1")` : `s("${entry.name}")`;
    showInfo(`🎉 Saved! Use it like any other sound: <code>${esc(ex)}</code>. Click <b>+</b> next to it to add it to your code.`);
    preview(entry.name);
  } catch (e) {
    err.textContent = e.message;
    err.classList.remove("hidden");
    $("uploadReplaceBtn").classList.toggle("hidden", e.code !== "exists");
  } finally {
    $("uploadSaveBtn").disabled = false;
  }
}

$("uploadBtn").onclick = () => (APP ? addProjectSounds() : $("uploadInput").click());
$("uploadInput").onchange = (e) => { openUpload(e.target.files); e.target.value = ""; };
$("uploadSaveBtn").onclick = () => saveUpload(false);
$("uploadReplaceBtn").onclick = () => saveUpload(true);
$("uploadCancelBtn").onclick = () => upDialog.close();

// drag & drop audio files onto the Sound library
const lib = $("library");
lib.addEventListener("dragover", (e) => { if ([...e.dataTransfer.types].includes("Files")) { e.preventDefault(); lib.classList.add("dragging"); } });
lib.addEventListener("dragleave", (e) => { if (!lib.contains(e.relatedTarget)) lib.classList.remove("dragging"); });
lib.addEventListener("drop", (e) => {
  e.preventDefault();
  lib.classList.remove("dragging");
  if (APP) addProjectSounds([...e.dataTransfer.files].map((f) => APP.pathForFile(f)).filter(Boolean));
  else openUpload(e.dataTransfer.files);
});

async function preview(name, n = 0) {
  await ready;
  try {
    const ac = window.getAudioContext();
    if (ac.state !== "running") await ac.resume();
    const isSynth = ["sine", "triangle", "square", "sawtooth", "white", "pink", "brown"].includes(name);
    const tonal = isSynth || ["piano", "superpiano", "bass"].includes(name);
    const value = tonal ? { s: name, note: "c4", gain: 0.6 } : { s: name, n };
    const own = MySounds.isOwn(name);
    if (state.output === "superdirt" && own) {
      showInfo(`Your own sounds play in the <b>browser</b> only. To use <code>${esc(name)}</code> with SuperDirt, put the files in a folder named <code>${esc(name)}</code> and load it in SuperCollider with <code>~dirt.loadSoundFiles("/path/to/${esc(name)}");</code>`);
    }
    if (state.output === "superdirt" && !own) {
      if (await ensureDirt()) SuperDirt.playNow(value);
      return;
    }
    await window.superdough(value, ac.currentTime + 0.05, isSynth ? 0.4 : 1);
  } catch (e) {
    showError(e);
  }
}

function insertSound(name, isSynth, variations = 1) {
  const start = editor.selectionStart;
  const before = editor.value.slice(0, start);
  const quotes = (before.match(/"/g) || []).length;
  editor.focus();
  if (quotes % 2 === 1 && !isSynth) {
    // cursor is inside a "pattern": add the name at the cursor
    const pad = /\s$|"$/.test(before) ? "" : " ";
    document.execCommand("insertText", false, pad + name + " ");
  } else {
    let code = editor.value.replace(/\s+$/, "");
    if (code && !/^\s*\$:/m.test(code)) {
      // turn the existing single pattern into a layer so both play
      code = code.replace(/^(?!\s*(\/\/|set|$))/m, "$: ");
    }
    const line = isSynth ? `$: note("c3 e3 g3 c4").s("${name}")`
      : variations > 1 ? `$: n("${[...Array(Math.min(variations, 4)).keys()].join(" ")}").s("${name}")`
      : `$: s("${name}*4")`;
    editor.value = (code ? code + "\n" : "") + line;
    editor.dispatchEvent(new Event("input"));
  }
  refreshEditor();
  showInfo(`Added <code>${esc(name)}</code>. Press <b>▶ Play</b> to hear it.`);
}

/* ---------------- sound output: browser or SuperDirt ---------------- */
const dirtDialog = $("dirtHelp");
const DIRT_TEXT = {
  off: "Not connected",
  connecting: "Connecting…",
  connected: "✓ Connected — press Play and the sound comes from SuperDirt",
  unconfirmed: "Sending to SuperDirt on port 57120, but it didn't say hello back. If you hear nothing, check step 2 (SuperDirt.start).",
  error: APP ? "✗ Couldn't send to SuperDirt on port 57120" : "✗ Can't reach the bridge on ws://localhost:8080 — check steps 2 and 3",
};
if (APP) {
  document.querySelectorAll("#dirtHelp .web-only").forEach((el) => el.classList.add("hidden"));
  document.querySelectorAll("#dirtHelp .app-only").forEach((el) => el.classList.remove("hidden"));
}
function renderOutput() {
  document.querySelectorAll("[data-out]").forEach((b) => b.classList.toggle("active", b.dataset.out === state.output));
  const s = SuperDirt.status;
  const dot = $("outputDot");
  dot.className = "out-dot " + (state.output === "superdirt" ? s : "browser");
  dot.title = state.output === "superdirt" ? "SuperDirt: " + DIRT_TEXT[s] : "Playing in the browser";
  $("dirtStatus").textContent = DIRT_TEXT[s];
  $("dirtStatus").className = "dirt-status " + s;
}
SuperDirt.onStatus(renderOutput);

async function setOutput(out) {
  if (out === state.output) return;
  const wasPlaying = state.playing;
  stop();
  state.output = out;
  save();
  renderOutput();
  if (out === "superdirt") {
    const ok = await ensureDirt();
    if (!ok) { dirtDialog.showModal(); return; }
    showInfo("🔊 Sound now comes from <b>SuperDirt</b>. The picture and the challenges work exactly the same.");
  } else {
    SuperDirt.disconnect();
    showInfo("🔈 Sound now plays in the <b>browser</b>.");
  }
  if (wasPlaying) play();
}
document.querySelectorAll("[data-out]").forEach((b) => (b.onclick = () => setOutput(b.dataset.out)));
$("dirtHelpBtn").onclick = () => dirtDialog.showModal();
$("dirtConnectBtn").onclick = async () => {
  if (state.output !== "superdirt") { state.output = "superdirt"; save(); }
  if (await ensureDirt()) { hideMessage(); renderOutput(); setTimeout(() => dirtDialog.close(), 900); }
  renderOutput();
};
$("dirtCloseBtn").onclick = () => dirtDialog.close();
document.addEventListener("click", (e) => {
  if (e.target.closest("[data-open-dirt-help]")) dirtDialog.showModal();
  const cp = e.target.closest("[data-copy]");
  if (cp) copy(cp.dataset.copy, "Copied!");
});

/* ---------------- modes, sharing ---------------- */
function setMode(mode) {
  if (state.mode === mode) return;
  stop();
  state.mode = mode;
  state.pattern = null;
  document.querySelectorAll(".mode[data-mode]").forEach((b) => b.classList.toggle("active", b.dataset.mode === mode));
  $("lessonPanel").classList.toggle("hidden", mode !== "learn");
  $("challengePanel").classList.toggle("hidden", mode !== "learn");
  $("playPanel").classList.toggle("hidden", mode !== "play");
  $("wheelPanel").classList.toggle("hidden", mode !== "wheel");
  $("wheelPanel").classList.remove("in-lesson");
  $("codeToggleBtn").classList.add("hidden");
  foldCode(false);
  hideMessage();
  if (mode === "play") setCode(state.play);
  else if (mode === "wheel") {
    setCode(state.wheel || LoopWheel.defaultCode());
    LoopWheel.codeChanged(editor.value);
  }
  else openLesson(state.lesson);
  renderNav();
}
document.querySelectorAll(".mode[data-mode]").forEach((b) => (b.onclick = () => setMode(b.dataset.mode)));
$("homeLink").onclick = (e) => { e.preventDefault(); setMode("learn"); };
$("menuBtn").onclick = () => $("sidebar").classList.toggle("open");

const b64 = {
  enc: (s) => btoa(unescape(encodeURIComponent(s))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, ""),
  dec: (s) => decodeURIComponent(escape(atob(s.replace(/-/g, "+").replace(/_/g, "/")))),
};
$("shareBtn").onclick = () => {
  const url = location.origin + location.pathname + "#code=" + b64.enc(editor.value);
  copy(url, "Share link copied!");
};
$("downloadBtn").onclick = () => {
  const t = toTidal(editor.value);
  const text = `// ---- Strudel / TidalSteps ----\n${editor.value}\n\n-- ---- TidalCycles ----\n${t.ok ? t.code : "-- " + t.error}\n`;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(new Blob([text], { type: "text/plain" }));
  a.download = "my-pattern.txt";
  a.click();
  URL.revokeObjectURL(a.href);
};

$("resetProgress").onclick = () => {
  if (!confirm("Forget all your progress and edited code? This can't be undone.")) return;
  state.done = {}; state.codes = {}; state.play = PLAY_DEFAULT; state.lesson = 0;
  save();
  state.mode = "learn";
  openLesson(0);
};

/* ---------------- backup and restore (website <-> Mac app, or between computers) ---------------- */
const WELCOME_KEY = "tidalsteps.welcomed";
const progressNow = () => ({
  lesson: state.lesson, lessonId: LESSONS[state.lesson].id, done: state.done, codes: state.codes,
  play: state.mode === "play" ? editor.value : state.play,
  wheel: state.mode === "wheel" ? editor.value : state.wheel,
});
$("backupBtn").onclick = async () => {
  try {
    const r = await downloadBackup(progressNow());
    toast(`💾 Backup saved: ${r.steps} finished step${r.steps === 1 ? "" : "s"}, your code${r.sounds ? `, ${r.sounds} sound${r.sounds === 1 ? "" : "s"}` : ""} (${r.mb < 0.1 ? "<0.1" : r.mb.toFixed(1)} MB).`);
  } catch (e) { showError(new Error("Couldn't make the backup: " + e.message)); }
};
$("restoreBtn").onclick = () => $("backupFile").click();
$("welcomeRestoreBtn").onclick = () => $("backupFile").click();
$("backupFile").onchange = async () => {
  const file = $("backupFile").files[0];
  $("backupFile").value = "";
  if (file) await restoreBackup(file);
};

async function restoreBackup(file) {
  let b;
  try { b = await readBackup(file); } catch (e) { showError(e); return; }
  const n = b.sounds.length;
  if (!APP && !confirm(`Restore this backup${b.exported ? " from " + new Date(b.exported).toLocaleDateString() : ""}?\n\nFinished steps are added to yours. Your Free play code is replaced by the backup's${n ? `, and ${n} sound${n === 1 ? "" : "s"} with the same name are replaced` : ""}.`)) return;
  try {
    Object.assign(state, mergeLessons(state, b.progress, lessonIndex));
    if (b.progress.wheel && (!state.wheel || state.wheel === LoopWheel.defaultCode())) state.wheel = b.progress.wheel;
    let where;
    if (APP) {
      // In the app, the browser's Free play code and sounds become a project of their own.
      const name = await P.create("From the browser", b.progress.play || PLAY_DEFAULT);
      if (n) await P.importData(name, b.sounds.map((s) => ({ sound: s.name, files: s.files.map((f) => ({ fileName: f.fileName, type: f.type, data: f.bytes })) })));
      await openProject(name);
      where = `the project “${name}”`;
    } else {
      for (const s of b.sounds) await MySounds.add(s.name, s.files.map((f) => new File([f.bytes], f.fileName, { type: f.type })), { replace: true });
      if (b.progress.play) state.play = b.progress.play;
      if (state.mode === "play") replaceCodeUndoable(state.play);
      await renderMySounds();
      where = "Free play";
    }
    save();
    localStorage.setItem(WELCOME_KEY, "1");
    $("welcomeBar").classList.add("hidden");
    if (state.mode === "learn") openLesson(state.lesson); else renderNav();
    toast(`📂 Restored: ${Object.keys(b.progress.done).length} finished step${Object.keys(b.progress.done).length === 1 ? "" : "s"}; code${n ? ` and ${n} sound${n === 1 ? "" : "s"}` : ""} in ${where}.`);
  } catch (e) {
    showError(new Error("Couldn't restore everything: " + (APP ? ipcMessage(e) : e.message)));
  }
}

// Mac app: on first launch, offer to bring in what you made on the website. If sounds from an
// earlier version of the app are still in its own storage, offer to move them into the project.
async function initWelcome() {
  let old = [];
  try { old = await MySounds.list(); } catch {}
  const firstRun = !localStorage.getItem(WELCOME_KEY);
  if (!firstRun && !old.length) return;
  $("welcomeText").innerHTML = old.length
    ? `You have ${old.length} sound${old.length === 1 ? "" : "s"} from an earlier version (<b>${old.map((e) => esc(e.name)).join(", ")}</b>). Move ${old.length === 1 ? "it" : "them"} into this project, so ${old.length === 1 ? "it's" : "they're"} in its folder with your code.`
    : `👋 Used TidalSteps on the website? Bring your progress, code and sounds: on the website, click <b>💾 Back up</b> under the lesson list, then choose that file here.`;
  $("welcomeMoveBtn").classList.toggle("hidden", !old.length);
  $("welcomeRestoreBtn").classList.toggle("hidden", !!old.length);
  $("welcomeBar").classList.remove("hidden");
}
$("welcomeCloseBtn").onclick = () => {
  localStorage.setItem(WELCOME_KEY, "1");
  $("welcomeBar").classList.add("hidden");
};
$("welcomeMoveBtn").onclick = async () => {
  try {
    const old = await MySounds.list();
    const groups = await Promise.all(old.map(async (e) => ({
      sound: e.name,
      files: await Promise.all(e.files.map(async (f) => ({ fileName: f.fileName, type: f.type || f.blob.type, data: new Uint8Array(await f.blob.arrayBuffer()) }))),
    })));
    const r = await P.importData(proj.name, groups);
    // only forget the old copies once they're safely in the project folder
    const moved = new Set(r.added.map((a) => a.sound));
    for (const e of old) if (moved.has(e.name)) await MySounds.remove(e.name);
    await registerProjectSounds(r.sounds);
    await renderMySounds();
    localStorage.setItem(WELCOME_KEY, "1");
    $("welcomeBar").classList.add("hidden");
    toast(`Moved ${r.added.map((a) => a.sound).join(", ")} into “${proj.name}”.`);
  } catch (e) { showError(new Error("Couldn't move the sounds: " + ipcMessage(e))); }
};

/* ---------------- loop wheel ---------------- */
// Wheel edits replace the code in a way that Ctrl/⌘ + Z can undo.
function replaceCodeUndoable(code) {
  const prev = document.activeElement;
  editor.focus();
  editor.select();
  if (!document.execCommand("insertText", false, code)) { editor.value = code; editor.dispatchEvent(new Event("input")); }
  refreshEditor();
  if (prev && prev !== editor && prev.focus) prev.focus();
}
LoopWheel.mount({
  setCode: replaceCodeUndoable,
  play: () => play(),
  stop: () => stop(),
  isPlaying: () => state.playing,
  cycle: () => (repl && state.playing ? repl.scheduler.now() : 0),
  projectSounds: () => Object.keys(proj.sounds),
  // how many samples a sound has (for bd:0, bd:1 …); null if it isn't a list of samples
  soundCount: (name) => {
    if (proj.sounds[name]) return proj.sounds[name].length;
    const m = DEMO_PACK.map[name];
    return Array.isArray(m) ? m.length : null;
  },
});

/* ---------------- audio out: meter, master volume, outputs, limiter ---------------- */
const AO = AudioOut;
const audioDialog = $("audioDialog");
const fmtDb = (db) => (db <= -40 ? "−∞ dB" : `${db > 0 ? "+" : db < 0 ? "−" : ""}${Math.abs(db).toFixed(1).replace(/\.0$/, "")} dB`);

function renderVolume() {
  const db = AO.settings.volumeDb;
  $("masterVol").value = db;
  $("masterVol2").value = db;
  $("volOut").textContent = fmtDb(db);
  $("masterVol").title = "Master volume: " + fmtDb(db);
}
// Below -40 on the slider means "off".
const volFromSlider = (v) => (Number(v) <= -40 ? -60 : Number(v));
$("masterVol").addEventListener("input", (e) => { AO.setVolumeDb(volFromSlider(e.target.value)); renderVolume(); });
$("masterVol2").addEventListener("input", (e) => { AO.setVolumeDb(volFromSlider(e.target.value)); renderVolume(); });
$("masterVol").addEventListener("dblclick", () => { AO.setVolumeDb(0); renderVolume(); }); // double-click: back to 0 dB

function renderOutputs() {
  const s = AO.settings;
  $("audioPick").classList.toggle("hidden", !AO.canPick);
  $("noPickNote").classList.toggle("hidden", AO.canPick);
  const opts = (sel, current, defLabel) => {
    const list = AO.outputs;
    let html = `<option value="">${esc(defLabel)}</option>` + list.map((o) => `<option value="${esc(o.id)}">${esc(o.label)}</option>`).join("");
    if (current && !list.some((o) => o.id === current)) html += `<option value="${esc(current)}">${esc(sel === "main" ? s.mainLabel : s.cueLabel)} (not plugged in)</option>`;
    return html;
  };
  $("mainOut").innerHTML = opts("main", s.main, "Mac default output");
  $("mainOut").value = s.main;
  $("cueOut").innerHTML = opts("cue", s.cue, "Mac default output");
  $("cueOut").value = s.cue;
  $("limiterOn").checked = s.limiter;
  $("multiNote").classList.toggle("hidden", !AO.multichannel);
}

$("audioBtn").onclick = async () => {
  await ready;
  await AO.listOutputs().catch(() => {});
  renderOutputs();
  renderVolume();
  audioDialog.showModal();
};
$("audioCloseBtn").onclick = () => audioDialog.close();
$("mainOut").onchange = async (e) => {
  try { await AO.setMain(e.target.value); toast("Main output: " + (e.target.selectedOptions[0] || {}).textContent); }
  catch (err) { showError(new Error("Couldn't switch to that output: " + err.message)); }
  renderOutputs();
};
$("cueOut").onchange = (e) => AO.setCue(e.target.value);
$("cueTestBtn").onclick = () => AO.testCue().catch((err) => showError(new Error("Couldn't play on the cue output: " + err.message)));
$("limiterOn").onchange = (e) => AO.setLimiter(e.target.checked);

AO.on((what) => {
  if (what && what.lost) showInfo(`🔌 <b>${esc(what.lost)}</b> was unplugged, so the sound moved to the Mac's default output. Plug it back in and it switches back.`);
  if (what && what.back) toast(`${what.back} is back: playing there again`);
  if (audioDialog.open && (what === "devices" || what === "route" || (what && what.kind))) renderOutputs();
});

// Meter: about 60 updates a second. -48 dB is empty, 0 dB is full.
const pct = (db) => Math.max(0, Math.min(100, ((db + 48) / 48) * 100));
function drawMeter() {
  if (repl && !document.hidden) {
    const { ch, limiting } = AO.levels();
    ch.forEach((c, i) => {
      $(i ? "meterR" : "meterL").style.width = pct(c.db) + "%";
      $(i ? "holdR" : "holdL").style.left = `calc(${pct(c.hold)}% - 2px)`;
    });
    $("meter").classList.toggle("clip", ch.some((c) => c.clip));
    $("meter").classList.toggle("limiting", limiting < -1);
    if (audioDialog.open) $("limitInfo").textContent = AO.settings.limiter && !AO.multichannel
      ? (limiting < -0.5 ? `Limiting now: turning peaks down by ${(-limiting).toFixed(1)} dB.` : "Not limiting right now.")
      : "";
  }
  requestAnimationFrame(drawMeter);
}
requestAnimationFrame(drawMeter);
renderVolume();

/* ---------------- projects (Mac app only) ---------------- */
// Each project is a folder in ~/Documents/TidalSteps: main.strudel, history/, sounds/.
const PROJECT_KEY = "tidalsteps.project";
const NEW_PROJECT_CODE = `// New project\nsetcpm(120/4)\n\n$: s("bd*4")\n`;
const ipcMessage = (e) => String((e && e.message) || e).replace(/^Error invoking remote method '[^']+': (Error: )?/, "");


function markSaved(what) {
  const t = new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", second: "2-digit" });
  $("projectSaved").textContent = `${what} · ${t}`;
}

// Called from save(): writes main.strudel when the Free play code changed.
function projectSave() {
  if (!P || !proj.name || state.play === proj.saved) return;
  const name = proj.name, code = state.play;
  proj.saving = P.save(name, code)
    .then(() => { if (proj.name === name) { proj.saved = code; markSaved("Saved"); } })
    .catch((e) => showError(new Error("Couldn't save the project: " + ipcMessage(e))));
}

// Called on every Play in Free play: keeps a copy in history/ (only if the code changed).
function projectSnapshot(code) {
  if (!P || !proj.name) return;
  state.play = code;
  projectSave();
  P.snapshot(proj.name, code).then((id) => { if (id) markSaved("Saved to History"); }).catch((e) => console.warn(e));
}

async function renderProjectList() {
  const list = await P.list();
  $("projectSelect").innerHTML = list.map((p) => `<option value="${esc(p.name)}">${esc(p.name)}</option>`).join("");
  $("projectSelect").value = proj.name;
}

async function openProject(name) {
  // finish writing the project we're leaving
  if (proj.name && state.mode === "play") { state.play = editor.value; projectSave(); }
  clearTimeout(saveTimer);
  await proj.saving;
  const p = await P.open(name);
  proj.name = p.name;
  proj.saved = p.code;
  state.play = p.code;
  localStorage.setItem(PROJECT_KEY, p.name);
  if (state.mode === "play") setCode(p.code);
  await renderProjectList();
  await registerProjectSounds(p.sounds);
  markSaved("Opened");
}

async function registerProjectSounds(map) {
  proj.sounds = map || {};
  renderProjectSounds();
  LoopWheel.refreshMySounds();
  const names = Object.keys(proj.sounds);
  if (!names.length) return;
  await ready;
  const base = `tidalsteps://project/${encodeURIComponent(proj.name)}/sounds/`;
  const encoded = Object.fromEntries(names.map((n) => [n, proj.sounds[n].map((f) => f.split("/").map(encodeURIComponent).join("/"))]));
  await window.samples(encoded, base);
}

function renderProjectSounds() {
  const root = $("projectSoundList");
  root.innerHTML = "";
  $("projectSoundsTitle").textContent = proj.name ? `Sounds in “${proj.name}”` : "Project sounds";
  const names = Object.keys(proj.sounds).sort();
  if (!names.length) {
    root.innerHTML = `<p class="empty-note">Drop audio files or a folder here, or use the button below. Each sub-folder becomes one sound, its files are <code>:0</code>, <code>:1</code> …</p>`;
    return;
  }
  for (const name of names) {
    const files = proj.sounds[name];
    const w = document.createElement("span");
    w.className = "sound project";
    const b = document.createElement("button");
    b.textContent = name;
    b.title = `Listen to ${name} (${files.length} file${files.length === 1 ? "" : "s"})`;
    b.onclick = () => preview(name);
    const c = document.createElement("span");
    c.className = "count"; c.textContent = files.length > 1 ? "×" + files.length : "";
    const a = document.createElement("button");
    a.className = "add"; a.textContent = "+"; a.title = "Add " + name + " to your code";
    a.onclick = () => insertSound(name, false, files.length);
    const r = document.createElement("button");
    r.className = "del"; r.textContent = "✎"; r.title = "Rename " + name;
    r.onclick = () => openSoundNames({ mode: "rename", from: name });
    const d = document.createElement("button");
    d.className = "del"; d.textContent = "×"; d.title = "Remove " + name + " from this project";
    d.onclick = async () => {
      if (!confirm(`Remove “${name}” from this project? Its files are deleted from the project's sounds folder. Your original files are not touched.`)) return;
      try { proj.sounds = await P.removeSound(proj.name, name); renderProjectSounds(); LoopWheel.refreshMySounds(); toast(`Removed ${name}`); }
      catch (e) { showError(new Error(ipcMessage(e))); }
    };
    w.append(b, c, a, r, d);
    root.appendChild(w);
  }
}

// Same rule as the Mac app uses for folder names: lower case, letters/numbers/_, starts with a letter.
function cleanSoundName(raw) {
  let n = String(raw || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  if (n && !/^[a-z]/.test(n)) n = "s" + n;
  return n;
}
const BUILT_IN = () => new Set([...DEMO_PACK.names, ...SOUNDS.flatMap((g) => g.items)]);
const baseName = (p) => String(p).split(/[\\/]/).pop();

// From the "Add sounds" button (opens a file picker) or files/folders dropped on the library.
// Nothing is copied until the user has seen and, if they like, changed the names.
async function addProjectSounds(paths) {
  if (!proj.name) return;
  try {
    if (!paths) paths = await P.pickPaths();
    if (!paths || !paths.length) return; // picker cancelled
    const groups = await P.scanSounds(paths);
    if (!groups.length) { showError(new Error("No audio files there. Try WAV, MP3, OGG, FLAC, M4A or AIFF.")); return; }
    openSoundNames({ mode: "add", groups });
  } catch (e) {
    showError(new Error("Couldn't add those sounds: " + ipcMessage(e)));
  }
}

let naming = null; // { mode: "add", groups } or { mode: "rename", from }

function openSoundNames(job) {
  naming = job;
  const add = job.mode === "add";
  $("soundNameTitle").textContent = add ? (job.groups.length > 1 ? `Name your ${job.groups.length} sounds` : "Name your sound") : `Rename “${job.from}”`;
  $("soundNameIntro").classList.toggle("hidden", !add);
  $("soundNameOkBtn").textContent = add ? "Add to project" : "Rename";
  $("soundNameCodeRow").classList.toggle("hidden", add || state.mode !== "play");
  const rows = add ? job.groups : [{ sound: job.from, files: proj.sounds[job.from] || [] }];
  $("soundNameRows").innerHTML = rows.map((g, i) => `
    <div class="name-row" data-i="${i}">
      <label class="field"><span>${add && rows.length > 1 ? `Sound ${i + 1}` : "Name"}</span>
        <input type="text" maxlength="40" autocomplete="off" spellcheck="false" value="${esc(g.sound)}" /></label>
      <div class="name-meta"><span>${g.files.length} file${g.files.length === 1 ? "" : "s"}</span><span class="use"></span></div>
      <p class="name-note hidden"></p>
      ${add ? `<details><summary>Files</summary><ul class="upload-files">${g.files.map((f, j) => `<li><code class="idx">${esc(g.sound)}${g.files.length > 1 ? ":" + j : ""}</code><span>${esc(baseName(f))}</span></li>`).join("")}</ul></details>` : ""}
    </div>`).join("");
  $("soundNameError").classList.add("hidden");
  $("soundNameRows").querySelectorAll("input").forEach((inp) => inp.addEventListener("input", checkSoundNames));
  checkSoundNames();
  $("soundNameDialog").showModal();
  const first = $("soundNameRows").querySelector("input");
  first.focus();
  first.select();
}

// Show how each name will be used, and warn about clashes. Returns the cleaned names, or null if one is empty.
function checkSoundNames() {
  const add = naming.mode === "add";
  const inputs = [...$("soundNameRows").querySelectorAll(".name-row")];
  const names = inputs.map((row) => cleanSoundName(row.querySelector("input").value));
  const builtIn = BUILT_IN();
  let ok = true;
  inputs.forEach((row, i) => {
    const n = names[i];
    const count = add ? naming.groups[i].files.length : (proj.sounds[naming.from] || []).length;
    row.querySelector(".use").innerHTML = n ? `use it as <code>s("${esc(n)}${count > 1 ? ":0" : ""}")</code>` : "";
    row.querySelectorAll("code.idx").forEach((c, j) => { c.textContent = (n || "name") + (count > 1 ? ":" + j : ""); });
    const notes = [];
    if (!n) { ok = false; notes.push("Type a name with at least one letter."); }
    else {
      const existing = proj.sounds[n];
      if (existing && !(naming.mode === "rename" && n === naming.from)) notes.push(`This project already has “${n}” (${existing.length} file${existing.length === 1 ? "" : "s"}). These are added after them, starting at ${n}:${existing.length}.`);
      if (builtIn.has(n)) notes.push(`While this project is open, “${n}” plays your sound instead of the built-in one.`);
      if (add && names.indexOf(n) !== i) notes.push(`Same name as sound ${names.indexOf(n) + 1}: they become one sound.`);
      if (n !== row.querySelector("input").value.trim()) notes.push(`Names can only use a–z, 0–9 and _, so it becomes “${n}”.`);
    }
    const note = row.querySelector(".name-note");
    note.innerHTML = notes.map(esc).join("<br>");
    note.classList.toggle("hidden", !notes.length);
  });
  $("soundNameOkBtn").disabled = !ok;
  return ok ? names : null;
}

async function confirmSoundNames() {
  const names = checkSoundNames();
  if (!names) return;
  const err = $("soundNameError");
  err.classList.add("hidden");
  $("soundNameOkBtn").disabled = true;
  try {
    if (naming.mode === "add") {
      const r = await P.importGroups(proj.name, naming.groups.map((g, i) => ({ sound: names[i], files: g.files })));
      $("soundNameDialog").close();
      await registerProjectSounds(r.sounds);
      const first = r.added[0].sound;
      showInfo(`🎉 Added ${r.added.map((a) => `<code>${esc(a.sound)}</code> (${a.files} file${a.files === 1 ? "" : "s"})`).join(", ")} to this project. Use it like any other sound: <code>s("${esc(first)}")</code>`);
      preview(first);
    } else {
      const from = naming.from;
      const r = await P.renameSound(proj.name, from, names[0]);
      $("soundNameDialog").close();
      await registerProjectSounds(r.sounds);
      if (r.sound !== from && state.mode === "play" && $("soundNameCode").checked) {
        renameInCode(from, r.sound);
        // the old files are gone: switch the playing pattern to the new name right away
        if (state.playing) play();
      }
      toast(`Renamed ${from} → ${r.sound}`);
    }
  } catch (e) {
    err.textContent = ipcMessage(e);
    err.classList.remove("hidden");
  } finally {
    $("soundNameOkBtn").disabled = false;
  }
}

// Replace a sound name inside the code's "…" strings only (s("kick:1 ~ kick") → s("boom:1 ~ boom")).
function renameInCode(from, to) {
  // sound names are only a–z, 0–9 and _, so they need no escaping in a RegExp
  const word = new RegExp(`(^|[^\\w.])${from}(?!\\w)`, "g");
  const code = editor.value.replace(/"([^"\n]*)"/g, (m, inner) => `"${inner.replace(word, `$1${to}`)}"`);
  if (code !== editor.value) replaceCodeUndoable(code);
}

$("soundNameOkBtn").onclick = confirmSoundNames;
$("soundNameCancelBtn").onclick = () => $("soundNameDialog").close();
$("soundNameRows").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); confirmSoundNames(); } });

function fmtTime(t) {
  return new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit", second: "2-digit" });
}

async function initProjects(sharedCode) {
  $("projectBar").classList.remove("hidden");
  $("projectSounds").classList.remove("hidden");
  $("playSaveNote").textContent = "Make anything you like. Your code is saved in the project folder as you type, and a copy goes into History every time you press Play.";
  $("uploadBtn").textContent = "⬆ Add sounds or a folder";
  $("downloadBtn").classList.add("hidden"); // the project folder already is the file
  $("shareBtn").classList.add("hidden"); // share links point at the website, not the app
  try { $("projectRoot").textContent = await P.root(); } catch {}

  $("projectSelect").onchange = (e) => openProject(e.target.value).catch((err) => showError(new Error(ipcMessage(err))));
  $("projectRevealBtn").onclick = () => P.reveal(proj.name);
  $("projectNewBtn").onclick = () => {
    $("projectName").value = "";
    $("projectCopy").checked = false;
    $("projectError").classList.add("hidden");
    $("projectDialog").showModal();
    $("projectName").focus();
  };
  const create = async () => {
    try {
      const name = await P.create($("projectName").value, $("projectCopy").checked ? editor.value : NEW_PROJECT_CODE);
      $("projectDialog").close();
      if (state.mode !== "play") setMode("play");
      await openProject(name);
      toast(`Created “${name}”`);
    } catch (e) {
      $("projectError").textContent = ipcMessage(e);
      $("projectError").classList.remove("hidden");
    }
  };
  $("projectCreateBtn").onclick = create;
  $("projectName").addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); create(); } });
  $("projectCancelBtn").onclick = () => $("projectDialog").close();

  $("projectHistoryBtn").onclick = async () => {
    const items = await P.history(proj.name);
    $("historyList").innerHTML = items.length
      ? items.map((h) => `<li><button data-id="${esc(h.id)}"><time>${esc(fmtTime(h.time))}</time><code>${esc(h.preview)}</code><span class="n">${h.bpm ? h.bpm + " BPM · " : ""}${h.lines} lines</span></button></li>`).join("")
      : `<li class="empty-note">Nothing yet. Press Play and a copy shows up here.</li>`;
    $("historyDialog").showModal();
  };
  $("historyList").onclick = async (e) => {
    const b = e.target.closest("button[data-id]");
    if (!b) return;
    const code = await P.readHistory(proj.name, b.dataset.id);
    $("historyDialog").close();
    if (state.mode !== "play") setMode("play");
    replaceCodeUndoable(code);
    toast("Loaded from History. ⌘Z brings back what you had.");
  };
  $("historyCloseBtn").onclick = () => $("historyDialog").close();

  // Open the last project, or make the first one from the code you already had.
  const list = await P.list();
  let name = localStorage.getItem(PROJECT_KEY);
  if (sharedCode != null) name = await P.create("Shared code", sharedCode);
  else if (!list.some((p) => p.name === name)) name = list[0] ? list[0].name : await P.create("My first project", state.play || PLAY_DEFAULT);
  await openProject(name);
  await initWelcome();
}

/* ---------------- start ---------------- */
renderLibrary();
renderMySounds();
renderOutput();
if (state.output === "superdirt") SuperDirt.connect().catch(() => {});
const shared = /#code=([\w-]+)/.exec(location.hash);
let sharedCode = null;
if (shared) {
  try { state.play = sharedCode = b64.dec(shared[1]); } catch {}
  history.replaceState(null, "", location.pathname);
  state.mode = "learn";
  setMode("play");
} else {
  openLesson(state.lesson);
}
if (APP) initProjects(sharedCode).catch((e) => showError(new Error("Couldn't open your projects folder: " + ipcMessage(e))));

// The Mac app's self-test and the browser console reach these by name.
Object.assign(window, { DEMO_PACK, SuperDirt, AudioOut, MySounds, LoopWheel, CodeDoctor });
