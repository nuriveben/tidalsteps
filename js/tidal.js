/*
 * Strudel → TidalCycles (Haskell) translator
 * ------------------------------------------
 * Converts the beginner-friendly subset of Strudel used in TidalSteps into
 * TidalCycles code you can paste into a Tidal editor (Pulsar, VS Code, Vim…)
 * running with SuperCollider + SuperDirt.
 *
 * It is deliberately small: it understands sound/note/n patterns, $: layers,
 * method chains (effects and transformations), stack(), simple arrow
 * functions (x => x.fast(2)), signals and setcpm(). Anything else throws an
 * Error naming the part it could not translate.
 */
(function () {
  // Strudel effect name -> Tidal effect name. Effects become `# name value`.
  const EFFECTS = {
    s: "s", sound: "s", n: "n", note: "note",
    gain: "gain", velocity: "velocity", amp: "amp", pan: "pan", speed: "speed",
    room: "room", size: "size", roomsize: "size", rsize: "size", dry: "dry",
    delay: "delay", delaytime: "delaytime", delayfeedback: "delayfeedback", delayfb: "delayfeedback",
    lpf: "lpf", cutoff: "cutoff", ctf: "cutoff", hpf: "hpf", hcutoff: "hcutoff", bpf: "bandf",
    lpq: "resonance", resonance: "resonance", hpq: "hresonance",
    vowel: "vowel", crush: "crush", coarse: "coarse", shape: "shape", distort: "distort",
    legato: "legato", attack: "attack", release: "release", sustain: "sustain", hold: "hold",
    begin: "begin", end: "end", cut: "cut", accelerate: "accelerate", squiz: "squiz",
    orbit: "orbit", octave: "octave", unit: "unit", loop: "loop",
  };

  // Strudel transformation -> Tidal function. These go in front: `name args $ pattern`.
  const TRANSFORMS = {
    fast: "fast", slow: "slow", hurry: "hurry", rev: "rev", palindrome: "palindrome",
    iter: "iter", ply: "ply", chop: "chop", striate: "striate", linger: "linger", segment: "segment",
    degradeBy: "degradeBy", degrade: "degrade", sometimes: "sometimes", often: "often", rarely: "rarely",
    almostNever: "almostNever", almostAlways: "almostAlways", sometimesBy: "sometimesBy",
    someCycles: "somecycles", every: "every", firstOf: "every", jux: "jux", superimpose: "superimpose",
    off: "off", swingBy: "swingBy", brak: "brak", shuffle: "shuffle", scramble: "scramble",
    rot: "rot", euclid: "euclid", euclidRot: "euclidOff", range: "range", chunk: "chunk",
  };

  const SIGNALS = ["sine", "cosine", "saw", "isaw", "tri", "square", "rand", "perlin", "irand"];
  const IGNORE = ["play", "color", "colour", "pianoroll", "punchcard", "_pianoroll", "_punchcard", "scope", "_scope", "analyze", "spectrum", "_spectrum"];

  // Built-in Strudel synths -> closest SuperDirt synth.
  const SYNTHS = {
    sawtooth: "supersaw", saw: "supersaw", square: "supersquare", sqr: "supersquare",
    triangle: "superpiano", tri: "superpiano", sine: "superpiano", sin: "superpiano",
    piano: "superpiano", white: "supernoise", pink: "supernoise", brown: "supernoise",
  };

  const SCALES = {
    "major pentatonic": "majPent", "minor pentatonic": "minPent", "harmonic minor": "harmonicMinor",
    "melodic minor": "melodicMinor", "whole tone": "whole", chromatic: "chromatic",
  };
  const ROOTS = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

  /* ---------------- tokenizer ---------------- */
  function tokenize(src) {
    const out = [];
    let i = 0;
    while (i < src.length) {
      const c = src[i];
      if (/\s/.test(c)) { i++; continue; }
      if (c === '"' || c === "'" || c === "`") {
        let j = i + 1;
        while (j < src.length && src[j] !== c) j++;
        out.push({ t: "str", v: src.slice(i + 1, j) });
        i = j + 1; continue;
      }
      const num = /^\d*\.?\d+(e-?\d+)?/.exec(src.slice(i));
      if (num && num[0]) { out.push({ t: "num", v: num[0] }); i += num[0].length; continue; }
      const id = /^[A-Za-z_$][\w$]*/.exec(src.slice(i));
      if (id) { out.push({ t: "id", v: id[0] }); i += id[0].length; continue; }
      if (src.startsWith("=>", i)) { out.push({ t: "p", v: "=>" }); i += 2; continue; }
      if ("().,+-*/[]".includes(c)) { out.push({ t: "p", v: c }); i++; continue; }
      throw new Error(`the symbol "${c}"`);
    }
    return out;
  }

  /* ---------------- parser ---------------- */
  function parse(src) {
    const toks = tokenize(src);
    let k = 0;
    const peek = (v) => toks[k] && toks[k].v === v;
    const eat = (v) => {
      if (!peek(v)) throw new Error(v ? `a missing "${v}"` : "the end of the code");
      return toks[k++];
    };

    function expr() {
      let l = term();
      while (toks[k] && "+-*/".includes(toks[k].v) && toks[k].t === "p") {
        const op = toks[k++].v;
        l = { t: "bin", op, l, r: term() };
      }
      return l;
    }
    function term() {
      let node = primary();
      while (peek(".")) {
        k++;
        const name = toks[k++].v;
        const args = peek("(") ? argList() : [];
        node = { t: "method", obj: node, name, args };
      }
      return node;
    }
    function argList() {
      eat("(");
      const args = [];
      while (!peek(")")) {
        args.push(expr());
        if (peek(",")) k++;
        else break;
      }
      eat(")");
      return args;
    }
    function primary() {
      const tk = toks[k++];
      if (!tk) throw new Error("the end of the code");
      if (tk.t === "str") return { t: "str", v: tk.v };
      if (tk.t === "num") return { t: "num", v: tk.v };
      if (tk.v === "-") { const n = primary(); return { t: "neg", v: n }; }
      if (tk.v === "(") {
        // arrow function: (x) => ...
        if (toks[k] && toks[k].t === "id" && toks[k + 1] && toks[k + 1].v === ")" && toks[k + 2] && toks[k + 2].v === "=>") {
          const param = toks[k].v; k += 3;
          return { t: "arrow", param, body: expr() };
        }
        const e = expr(); eat(")"); return { t: "paren", e };
      }
      if (tk.t === "id") {
        if (peek("=>")) { k++; return { t: "arrow", param: tk.v, body: expr() }; }
        if (peek("(")) return { t: "call", name: tk.v, args: argList() };
        return { t: "id", name: tk.v };
      }
      throw new Error(`"${tk.v}"`);
    }

    const node = expr();
    if (k < toks.length) throw new Error(`"${toks[k].v}"`);
    return node;
  }

  /* ---------------- translation ---------------- */
  const q = (s) => `"${s}"`;

  // a value used as an argument (number, string pattern, signal, nested pattern)
  function val(node) {
    switch (node.t) {
      case "str": return q(node.v);
      case "num": return node.v;
      case "neg": return `(-${val(node.v)})`;
      case "paren": return `(${val(node.e)})`;
      case "bin": return `(${val(node.l)} ${node.op} ${val(node.r)})`;
      case "id":
        if (SIGNALS.includes(node.name) || node.name === "rev") return node.name;
        throw new Error(`"${node.name}"`);
      default: {
        const p = pattern(node);
        return /\s/.test(p) && !/^\(.*\)$/.test(p) ? `(${p})` : p;
      }
    }
  }

  // a function argument, as in every(4, fast(2)) or jux(rev) or sometimes(x => x.speed(2))
  function fn(node) {
    if (node.t === "id") {
      if (TRANSFORMS[node.name]) return TRANSFORMS[node.name];
      throw new Error(`"${node.name}"`);
    }
    if (node.t === "call") return `(${step(node.name, node.args)})`;
    if (node.t === "arrow") {
      const steps = [];
      let n = node.body;
      while (n.t === "method") { steps.unshift(n); n = n.obj; }
      if (n.t !== "id" || n.name !== node.param) throw new Error("this arrow function");
      const parts = steps.map((m) => `(${step(m.name, m.args)})`).reverse();
      return parts.length === 1 ? parts[0] : `(${parts.join(" . ")})`;
    }
    throw new Error("this function");
  }

  // one method/function as a Tidal piece: "fast 2", "# room 0.5", "every 4 (fast 2)"
  function step(name, args) {
    if (EFFECTS[name]) {
      let v = args.length ? val(args[0]) : "";
      if (name === "s" || name === "sound") v = synth(args[0]);
      return `# ${EFFECTS[name]} ${v}`.trim();
    }
    if (name === "add") {
      const a = args[0];
      if (a && a.t === "call" && EFFECTS[a.name]) return `|+ ${EFFECTS[a.name]} ${val(a.args[0])}`;
      return `|+ n ${val(a)}`;
    }
    if (TRANSFORMS[name]) {
      const fnArgNames = ["every", "firstOf", "jux", "superimpose", "sometimes", "often", "rarely", "almostNever", "almostAlways", "sometimesBy", "someCycles", "off", "chunk"];
      const out = args.map((a) => (a.t === "arrow" || (a.t === "id" && TRANSFORMS[a.name]) || (fnArgNames.includes(name) && a.t === "call" && (TRANSFORMS[a.name] || EFFECTS[a.name])) ? fn(a) : val(a)));
      return [TRANSFORMS[name], ...out].join(" ");
    }
    throw new Error(`.${name}()`);
  }

  function synth(node) {
    if (node && node.t === "str" && SYNTHS[node.v]) return q(SYNTHS[node.v]);
    return val(node);
  }

  // a whole pattern expression
  function pattern(node) {
    if (node.t === "paren") return pattern(node.e);
    if (node.t === "id" && SIGNALS.includes(node.name)) return node.name;
    if (node.t === "str") return q(node.v);
    if (node.t === "call" && ["stack", "cat", "slowcat", "seq", "fastcat"].includes(node.name)) {
      const name = { stack: "stack", cat: "cat", slowcat: "cat", seq: "fastcat", fastcat: "fastcat" }[node.name];
      return `${name} [${node.args.map(pattern).join(", ")}]`;
    }
    if (node.t === "call" && EFFECTS[node.name]) {
      return chain(node, []);
    }
    if (node.t === "method" || (node.t === "id" && SIGNALS.includes(node.name))) {
      const methods = [];
      let n = node;
      while (n.t === "method") { methods.unshift(n); n = n.obj; }
      return chain(n, methods);
    }
    if (node.t === "call") throw new Error(`${node.name}()`);
    throw new Error("this part");
  }

  function chain(base, methods) {
    // collect scale() and s() to handle them specially
    const scaleM = methods.find((m) => m.name === "scale");
    let hasSound = base.t === "call" && (base.name === "s" || base.name === "sound");
    let isNote = base.t === "call" && (base.name === "note" || base.name === "n");
    let cur;

    if (base.t === "call" && EFFECTS[base.name]) {
      const arg = base.args[0];
      if (scaleM && (base.name === "n" || base.name === "note")) {
        const sv = scaleM.args[0];
        if (!sv || sv.t !== "str") throw new Error("a patterned scale");
        const m = /^\s*([a-gA-G])([#bs]?)(\d*)\s*:\s*(.+)$/.exec(sv.v);
        if (!m) throw new Error(`the scale "${sv.v}"`);
        let root = ROOTS[m[1].toLowerCase()] + (m[2] === "#" || m[2] === "s" ? 1 : m[2] === "b" ? -1 : 0);
        const name = SCALES[m[4].trim()] || m[4].trim().replace(/\s+(\w)/g, (_, c) => c.toUpperCase());
        cur = `n (scale ${q(name)} ${val(arg)}${root ? ` + ${root}` : ""})`;
      } else if (base.name === "s" || base.name === "sound") {
        cur = `s ${synth(arg)}`;
      } else {
        cur = `${EFFECTS[base.name]} ${val(arg)}`;
      }
    } else if (base.t === "id" && SIGNALS.includes(base.name)) {
      cur = base.name;
    } else {
      cur = `(${pattern(base)})`;
    }

    let dollar = false; // does `cur` currently start with "something $"?
    const notes = [];
    for (const m of methods) {
      if (m.name === "scale") continue;
      if (IGNORE.includes(m.name)) continue;
      if (m.name === "bank") { notes.push(`drum bank ${m.args[0] && m.args[0].t === "str" ? m.args[0].v : ""} has no Tidal equivalent — use a SuperDirt sample folder instead`); continue; }
      if (m.name === "s" || m.name === "sound") hasSound = true;
      if (m.name === "lpq" && m.args[0] && m.args[0].t === "num") {
        cur += ` # resonance ${Math.min(0.9, +m.args[0].v / 25).toFixed(2).replace(/0+$/, "").replace(/\.$/, "")}`;
        continue;
      }
      if (m.name === "range" && base.t === "id") { cur = `range ${m.args.map(val).join(" ")} ${wrap(cur)}`; continue; }
      if (m.name === "delay" && !methods.some((x) => x.name === "delaytime")) {
        cur += ` ${step("delay", m.args)} # delaytime 0.25 # delayfeedback 0.5`;
        continue;
      }
      const piece = step(m.name, m.args);
      if (piece.startsWith("#") || piece.startsWith("|+")) {
        const patterned = m.args[0] && m.args[0].t !== "num";
        cur = dollar && patterned ? `(${cur}) ${piece}` : `${cur} ${piece}`;
        if (dollar && patterned) dollar = false;
      } else {
        cur = `${piece} $ ${cur}`;
        dollar = true;
      }
    }
    if (isNote && !hasSound) cur += ` # s "superpiano"`;
    if (base.t === "id" && methods.length) cur = `(${cur})`;
    return notes.length ? `${cur}\n   -- ${notes.join("; ")}` : cur;
  }

  const wrap = (s) => (/\s/.test(s) ? `(${s})` : s);

  /* ---------------- program ---------------- */
  function translate(code) {
    // split off line comments, keep full-line comments as Tidal comments
    const lines = code.split("\n");
    const blocks = []; // {kind: 'comment'|'stmt', text}
    for (const raw of lines) {
      const ci = commentIndex(raw);
      const body = (ci >= 0 ? raw.slice(0, ci) : raw).trimEnd();
      const comment = ci >= 0 ? raw.slice(ci + 2).trim() : "";
      if (!body.trim()) {
        if (comment) blocks.push({ kind: "comment", text: comment });
        else blocks.push({ kind: "blank" });
        continue;
      }
      if (/^\s*(_?\$:|setcpm|setcps|setCpm|setCps)/.test(body) || !blocks.some((b) => b.kind === "stmt")) {
        blocks.push({ kind: "stmt", text: body });
      } else {
        // continuation of the previous statement
        const prev = [...blocks].reverse().find((b) => b.kind === "stmt");
        prev.text += "\n" + body;
        // remove blank/comment markers that were pushed in between, keep order simple
      }
    }

    let d = 0;
    const out = [];
    for (const b of blocks) {
      if (b.kind === "blank") { if (out.length && out[out.length - 1] !== "") out.push(""); continue; }
      if (b.kind === "comment") { out.push(`-- ${b.text}`); continue; }
      let text = b.text.trim();
      let m;
      if ((m = /^set(cpm|cps|Cpm|Cps)\(([\s\S]*)\)\s*;?$/.exec(text))) {
        const v = val(parse(m[2]));
        out.push(m[1].toLowerCase() === "cpm" ? `setcps (${v.replace(/^\((.*)\)$/, "$1")}/60)` : `setcps ${v}`);
        continue;
      }
      let muted = false;
      if (text.startsWith("_$:")) { muted = true; text = text.slice(3); }
      else if (text.startsWith("$:")) text = text.slice(2);
      d++;
      const t = pattern(parse(text.replace(/;\s*$/, "")));
      out.push(`${muted ? "-- " : ""}d${d} $ ${t.replace(/\n/g, "\n")}`);
    }
    while (out.length && out[out.length - 1] === "") out.pop();
    return out.join("\n");
  }

  // index of a // comment that is not inside quotes
  function commentIndex(line) {
    let quote = null;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (quote) { if (c === quote) quote = null; continue; }
      if (c === '"' || c === "'" || c === "`") { quote = c; continue; }
      if (c === "/" && line[i + 1] === "/") return i;
    }
    return -1;
  }

  window.toTidal = function (code) {
    try {
      return { ok: true, code: translate(code) };
    } catch (e) {
      return { ok: false, error: `I can't translate ${e.message} to Tidal automatically yet.` };
    }
  };
  window.stripComments = function (code) {
    return code.split("\n").map((l) => { const i = commentIndex(l); return i >= 0 ? l.slice(0, i) : l; }).join("\n");
  };
})();
