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
 * One ring = one s("…") line (one sound, 1–16 steps). One loop = one stack().
 * Anything else makes the wheel step aside ("locked"): the code still plays.
 */
(function (root) {
  const MAX_STEPS = 16, MAX_RINGS = 6, MAX_LOOPS = 6;
  const NAME_RE = /^[A-Za-z0-9_][A-Za-z0-9_:.-]*$/;

  /* ---------------- model <-> code ---------------- */
  function parseMini(str, hint) {
    const t = str.trim();
    let m = /^([A-Za-z0-9_][A-Za-z0-9_:.-]*)\*(\d+)$/.exec(t);
    if (m) {
      const n = +m[2];
      if (n < 1 || n > MAX_STEPS) return null;
      return { s: m[1], steps: new Array(n).fill(1) };
    }
    if (!t) return null;
    const toks = t.split(/\s+/);
    if (toks.length > MAX_STEPS) return null;
    let s = null;
    const steps = [];
    for (const k of toks) {
      if (k === "~") { steps.push(0); continue; }
      if (!NAME_RE.test(k)) return null;
      if (s && s !== k) return null; // one sound per ring
      s = k;
      steps.push(1);
    }
    s = s || hint;
    if (!s) return null;
    return { s, steps };
  }

  // returns a ring, undefined for a blank line, or null if the line isn't a ring
  function parseRing(line) {
    const t = line.trim();
    if (!t) return undefined;
    const m = /^(\/\/\s*)?s\("([^"]*)"\)\s*,?\s*(?:muted|\/\/\s*([A-Za-z0-9_][A-Za-z0-9_:.-]*)?)?\s*$/.exec(t);
    if (!m) return null;
    const r = parseMini(m[2], m[3]);
    if (!r) return null;
    r.mute = !!m[1];
    return r;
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
        if (i >= lines.length || !rings.length || rings.length > MAX_RINGS) return null;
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

  function mini(r) {
    if (r.steps.every((x) => x)) return r.steps.length === 1 ? r.s : `${r.s}*${r.steps.length}`;
    return r.steps.map((x) => (x ? r.s : "~")).join(" ");
  }

  function generate(model) {
    let t = `// Loop Wheel: each ring is one s("…") line, each loop is one stack().\n`;
    t += `// Change the code or tap the wheel: they stay in sync.\n`;
    t += `setcpm(${+model.bpm.toFixed(2)}/4)\n\n`;
    for (const l of model.loops) {
      t += `const ${l.name} = stack(\n`;
      for (const r of l.rings) {
        const hint = r.steps.some((x) => x) ? "" : `  // ${r.s}`;
        t += r.mute ? `  // s("${mini(r)}"),  muted\n` : `  s("${mini(r)}"),${hint}\n`;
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
  function defaultModel() {
    return {
      bpm: 120,
      loops: [
        { name: "A", repeat: 4, rings: [
          { s: "bd", steps: bits("1111"), mute: false },
          { s: "sd", steps: bits("00100010"), mute: false },
          { s: "arpy", steps: bits("101001"), mute: false },
          { s: "hh", steps: bits("1011101010111010"), mute: false },
        ] },
        { name: "B", repeat: 2, rings: [
          { s: "bd", steps: bits("1010"), mute: false },
          { s: "cp", steps: bits("001001"), mute: false },
          { s: "oh", steps: bits("0101"), mute: false },
          { s: "hh", steps: bits("11111111"), mute: false },
        ] },
      ],
    };
  }

  const Model = { parse, generate, resample, loopAt, defaultModel, defaultCode: () => generate(defaultModel()) };
  if (typeof module !== "undefined" && module.exports) { module.exports = Model; return; }

  /* ---------------- UI ---------------- */
  const NS = "http://www.w3.org/2000/svg";
  const COLORS = ["#16c2a8", "#f5b14c", "#6fc3ff", "#ff8fb3", "#a7e86b", "#c79bff"];
  const R_IN = 44, R_OUT = 156, GAP = 4;
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

  let api = null, model = null, locked = false, sel = 0, segEls = [], myNames = [], playTimer = null, raf = null;

  function pt(r, a) { return [(r * Math.sin(a)).toFixed(2), (-r * Math.cos(a)).toFixed(2)]; }
  function sector(r0, r1, a0, a1) {
    const large = a1 - a0 > Math.PI ? 1 : 0;
    const [x0, y0] = pt(r1, a0), [x1, y1] = pt(r1, a1), [x2, y2] = pt(r0, a1), [x3, y3] = pt(r0, a0);
    return `M${x0} ${y0}A${r1} ${r1} 0 ${large} 1 ${x1} ${y1}L${x2} ${y2}A${r0} ${r0} 0 ${large} 0 ${x3} ${y3}Z`;
  }
  function segs(loop) {
    const out = [], n = loop.rings.length;
    const w = (R_OUT - R_IN - GAP * (n - 1)) / n;
    loop.rings.forEach((ring, i) => {
      const r0 = R_IN + i * (w + GAP), r1 = r0 + w, k = ring.steps.length;
      const pad = k === 1 ? 0 : 1.4 / ((r0 + r1) / 2);
      ring.steps.forEach((on, j) => {
        const a0 = (j / k) * 2 * Math.PI + pad, a1 = ((j + 1) / k) * 2 * Math.PI - pad - (k === 1 ? 1e-4 : 0);
        out.push({ i, j, on, d: sector(r0, r1, a0, a1), color: COLORS[i % COLORS.length], mute: ring.mute });
      });
    });
    return out;
  }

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
      p.setAttribute("class", "w-seg" + (s.on ? " on" : ""));
      if (s.on) p.style.fill = s.color;
      const ring = loop.rings[s.i];
      p.setAttribute("aria-label", `${ring.s}, step ${s.j + 1} of ${ring.steps.length}${s.on ? ", on" : ""}`);
      if (!locked) {
        p.setAttribute("tabindex", "0");
        p.setAttribute("role", "button");
        p.setAttribute("aria-pressed", s.on ? "true" : "false");
        const toggle = () => {
          const st = model.loops[sel].rings[s.i].steps;
          st[s.j] = st[s.j] ? 0 : 1;
          commit();
          const el = segEls[s.i] && segEls[s.i][s.j];
          if (el) el.focus();
        };
        p.addEventListener("click", toggle);
        p.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggle(); } });
      }
      groups[s.i].appendChild(p);
      segEls[s.i][s.j] = p;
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
      `<path d="${s.d}" fill="${s.on ? s.color : "#1b3038"}" opacity="${s.mute ? 0.3 : 1}"></path>`).join("") + `</svg>`;
  }

  function drawChain() {
    const ch = $("wheelChain");
    ch.innerHTML = model.loops.map((l, i) =>
      (i ? `<span class="w-arrow" aria-hidden="true">→</span>` : "") +
      `<button type="button" class="w-loop" data-i="${i}" aria-pressed="${i === sel}" aria-label="Loop ${l.name}, plays ${l.repeat} times">${thumb(l)}<span>${l.name} ×${l.repeat}</span></button>`
    ).join("") + (!locked && model.loops.length < MAX_LOOPS
      ? `<button type="button" class="w-loop w-add" id="wheelAddLoop" title="Add a loop (starts as a copy of this one)"><span class="plus">+</span><span>Add loop</span></button>` : "");
    ch.querySelectorAll(".w-loop[data-i]").forEach((b) => (b.onclick = () => { sel = +b.dataset.i; render(); }));
    const add = $("wheelAddLoop");
    if (add) add.onclick = () => {
      const src = model.loops[sel];
      const name = "ABCDEF".split("").find((n) => !model.loops.some((l) => l.name === n));
      model.loops.splice(sel + 1, 0, { name, repeat: 2, rings: src.rings.map((r) => ({ s: r.s, steps: r.steps.slice(), mute: r.mute })) });
      sel++;
      commit();
    };
  }

  function soundOptions(current) {
    const builtIn = (root.SOUNDS || []).filter((g) => !/synth/i.test(g.group));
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
    box.innerHTML = loop.rings.map((r, i) => `
      <div class="w-ring">
        <span class="w-swatch" style="background:${COLORS[i % COLORS.length]}"></span>
        <select id="wheel-ring-${i}" data-i="${i}" aria-label="Sound for ring ${i + 1}">${soundOptions(r.s)}</select>
        <span class="w-stepper" title="Slices"><button type="button" data-i="${i}" data-d="-1" aria-label="Fewer slices">−</button><output>${r.steps.length}</output><button type="button" data-i="${i}" data-d="1" aria-label="More slices">+</button></span>
        <button type="button" class="w-icon" data-mute="${i}" aria-pressed="${r.mute}" title="${r.mute ? "Unmute" : "Mute"}">M</button>
        <button type="button" class="w-icon" data-rm="${i}" title="Remove ring"${loop.rings.length < 2 ? " disabled" : ""}>×</button>
      </div>`).join("");
    box.querySelectorAll("select").forEach((s) => (s.onchange = () => { loop.rings[+s.dataset.i].s = s.value; commit(); }));
    box.querySelectorAll("[data-d]").forEach((b) => (b.onclick = () => {
      const r = loop.rings[+b.dataset.i], n = Math.max(1, Math.min(MAX_STEPS, r.steps.length + +b.dataset.d));
      if (n !== r.steps.length) { r.steps = resample(r.steps, n); commit(); }
    }));
    box.querySelectorAll("[data-mute]").forEach((b) => (b.onclick = () => { const r = loop.rings[+b.dataset.mute]; r.mute = !r.mute; commit(); }));
    box.querySelectorAll("[data-rm]").forEach((b) => (b.onclick = () => { loop.rings.splice(+b.dataset.rm, 1); commit(); }));
    $("wheelAddRing").disabled = loop.rings.length >= MAX_RINGS;
    $("wheelRemoveLoop").disabled = model.loops.length < 2;
  }

  function render() {
    if (!model) return;
    sel = Math.min(sel, model.loops.length - 1);
    drawWheel();
    drawChain();
    drawSide();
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
      const cur = Math.floor(frac * row.length);
      row.forEach((el, j) => el.classList.toggle("now", sounding === sel && j === cur && !loop.rings[i].mute));
    });
  }

  // the code in the editor changed (typing, undo, reset, mode switch)
  function codeChanged(code) {
    const m = parse(code);
    if (m) { model = m; locked = false; }
    else { locked = true; if (!model) model = defaultModel(); }
    render();
  }

  async function refreshMySounds() {
    try { myNames = (await root.MySounds.list()).map((e) => e.name); } catch { myNames = []; }
    // In the Mac app, the open project's sounds count as "my sounds" too.
    const proj = typeof root.projectSoundNames === "function" ? root.projectSoundNames() : [];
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
      l.rings.push({ s: pick, steps: new Array(8).fill(0), mute: false });
      commit();
    };
    $("wheelRemoveLoop").onclick = () => {
      if (locked || model.loops.length < 2) return;
      model.loops.splice(sel, 1);
      sel = Math.max(0, sel - 1);
      commit();
    };
    refreshMySounds();
    if (!raf) frame();
  }

  root.LoopWheel = { ...Model, mount, codeChanged, refreshMySounds, playStateChanged: () => model && drawWheel() };
})(typeof window !== "undefined" ? window : globalThis);
