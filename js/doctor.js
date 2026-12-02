/*
 * Code doctor
 * -----------
 * Looks at a learner's code (and the error it produced, if any) and finds the
 * most likely beginner mistakes. Each hint explains the problem in plain words,
 * points at a line, and — where it can — offers a ready-made fix.
 *
 *   CodeDoctor.diagnose(code, { error, sounds, functions, pattern })
 *     -> [{ id, line, html, fix }]      fix = the whole corrected code, or null
 *
 * Plain rules, no AI, works offline. Every rule is a small function in RULES,
 * so contributors can add new ones easily (see CONTRIBUTING.md).
 */
(function () {
  /* ---------------- helpers ---------------- */
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);
  const code_ = (s) => `<code>${esc(s)}</code>`;

  // Split one line into code / string / comment pieces (quote-aware).
  function scanLine(line) {
    const parts = [];
    let i = 0, start = 0, mode = "code", quote = null;
    const push = (end, type) => { if (end > start) parts.push({ type, text: line.slice(start, end), start }); start = end; };
    while (i < line.length) {
      const c = line[i];
      if (mode === "code") {
        if (c === "/" && line[i + 1] === "/") { push(i, "code"); parts.push({ type: "comment", text: line.slice(i), start: i }); return parts; }
        if (c === '"' || c === "'" || c === "`") { push(i, "code"); mode = "str"; quote = c; }
      } else if (c === quote) {
        i++; push(i, "str"); mode = "code"; continue;
      }
      i++;
    }
    push(i, mode === "str" ? "openstr" : "code");
    return parts;
  }
  const codeOnly = (line) => scanLine(line).filter((p) => p.type === "code").map((p) => p.text).join(" ");

  // Edit distance where swapped letters (fsat -> fast) count as one mistake.
  function lev(a, b) {
    const m = a.length, n = b.length;
    const d = Array.from({ length: m + 1 }, (_, i) => [i, ...Array(n).fill(0)]);
    for (let j = 0; j <= n; j++) d[0][j] = j;
    for (let i = 1; i <= m; i++) {
      for (let j = 1; j <= n; j++) {
        d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) d[i][j] = Math.min(d[i][j], d[i - 2][j - 2] + 1);
      }
    }
    return d[m][n];
  }

  // Best match for a misspelled word: same letters ignoring case first, then small typos.
  function closest(word, candidates, preferred = []) {
    const lw = word.toLowerCase();
    const all = [...new Set([...preferred, ...candidates])];
    const exactCase = all.find((c) => c.toLowerCase() === lw);
    if (exactCase) return exactCase;
    const limit = word.length <= 3 ? 1 : 2;
    let best = null, bestD = Infinity;
    for (const c of all) {
      if (Math.abs(c.length - word.length) > limit) continue;
      const d = lev(lw, c.toLowerCase()) - (preferred.includes(c) ? 0.5 : 0);
      if (d < bestD) { bestD = d; best = c; }
    }
    return bestD <= limit ? best : null;
  }

  const replaceLine = (code, i, newLine) => { const ls = code.split("\n"); ls[i] = newLine; return ls.join("\n"); };

  // Words a beginner is likely to mean (suggested first).
  const COMMON_FUNCTIONS = [
    "s", "sound", "note", "n", "stack", "cat", "seq", "setcpm", "setcps", "samples",
    "fast", "slow", "rev", "jux", "every", "sometimes", "often", "rarely", "degradeBy", "ply", "iter", "off", "superimpose", "palindrome", "chop",
    "gain", "room", "size", "delay", "delaytime", "delayfeedback", "pan", "speed", "lpf", "hpf", "lpq", "vowel", "crush", "shape", "legato", "attack", "release",
    "scale", "bank", "add", "range", "segment", "euclid",
    "sine", "saw", "square", "tri", "rand", "perlin", "irand", "choose",
  ];
  // Functions that start a new pattern (everything else needs a dot in front).
  const STARTERS = new Set(["s", "sound", "note", "n", "stack", "cat", "seq", "setcpm", "setcps", "samples", "silence", "arrange", "chord", "m"]);
  const SINGLE_NUMBER = ["gain", "room", "size", "delay", "delaytime", "delayfeedback", "pan", "speed", "lpq", "shape", "crush", "legato", "degradeBy", "velocity", "postgain", "attack", "release", "decay", "sustain", "fast", "slow", "lpf", "hpf", "setcpm", "setcps"];
  const NOTE_RE = /^[a-g](#|b|s)?-?\d?$/i;

  /* ---------------- rules ---------------- */
  // Each rule gets (code, ctx) and returns a hint, a list of hints, or nothing.
  const RULES = [
    // “Curly quotes” from documents, chat apps or keyboard auto-correct
    function curlyQuotes(code) {
      if (!/[“”„‟″‘’‚]/.test(code)) return;
      const line = code.split("\n").findIndex((l) => /[“”„‟″‘’‚]/.test(l));
      return {
        id: "curly-quotes", line, stop: true,
        html: `Some quotes are curly, like ${code_("“ ”")}. Code needs straight quotes ${code_('"')}. This often happens when you copy code from a document, or when your keyboard auto-corrects quotes.`,
        fix: code.replace(/[“”„‟″]/g, '"').replace(/[‘’‚]/g, "'"),
      };
    },

    // TidalCycles (Haskell) code pasted into TidalSteps
    function tidalSyntax(code) {
      const looks = code.split("\n").some((l) => /^\s*d\d+\s*\$/.test(l) || /^\s*hush\s*$/.test(l) || /^\s*setcps\s+[\d(]/.test(l) || /^\s*(s|sound|n|note)\s+"/.test(l) || /\s#\s*[a-z]+\s/.test(codeOnly(l)));
      if (!looks) return;
      const fix = fromTidal(code);
      return {
        id: "tidal-syntax", line: code.split("\n").findIndex((l) => /\$|#|^\s*(s|sound|n|note)\s+"/.test(l)), stop: true,
        html: `This looks like <b>TidalCycles (Haskell)</b> code. TidalSteps uses the browser version of the same language, which is written a little differently: ${code_('d1 $ s "bd" # room 0.3')} becomes ${code_('$: s("bd").room(0.3)')}.` +
          (fix ? "" : ` I couldn't convert all of it automatically.`),
        fix,
      };
    },

    // A string that never closes: s("bd sd)
    function openQuote(code) {
      const lines = code.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const parts = scanLine(lines[i]);
        const open = parts.find((p) => p.type === "openstr");
        if (!open) continue;
        const q = open.text[0];
        const rest = open.text.slice(1);
        const close = rest.search(/\)/);
        const fixed = close >= 0
          ? lines[i].slice(0, open.start + 1 + close) + q + lines[i].slice(open.start + 1 + close)
          : lines[i] + q;
        return {
          id: "open-quote", line: i, stop: true,
          html: `On line ${i + 1} a quote is opened but never closed. Every ${code_(q)} needs a partner: ${code_(fixed.trim())}`,
          fix: replaceLine(code, i, fixed),
        };
      }
    },

    // Brackets inside the quotes: "bd [sd sd" or "<a b"
    function miniBrackets(code) {
      const pairs = { "[": "]", "<": ">", "{": "}", "(": ")" };
      const closers = { "]": "[", ">": "<", "}": "{", ")": "(" };
      const lines = code.split("\n");
      for (let i = 0; i < lines.length; i++) {
        for (const p of scanLine(lines[i])) {
          if (p.type !== "str") continue;
          const inner = p.text.slice(1, -1);
          const stack = [];
          let extraAt = -1;
          for (let k = 0; k < inner.length; k++) {
            const c = inner[k];
            if (pairs[c]) stack.push(c);
            else if (closers[c]) {
              if (stack.length && stack[stack.length - 1] === closers[c]) stack.pop();
              else { extraAt = k; break; }
            }
          }
          if (extraAt >= 0) {
            const bad = inner[extraAt];
            const newInner = inner.slice(0, extraAt) + inner.slice(extraAt + 1);
            const fixed = lines[i].slice(0, p.start + 1) + newInner + lines[i].slice(p.start + p.text.length - 1);
            return {
              id: "mini-extra", line: i, stop: true,
              html: `On line ${i + 1}, inside the quotes, there's a ${code_(bad)} without a matching ${code_(closers[bad])} before it.`,
              fix: replaceLine(code, i, fixed),
            };
          }
          if (stack.length) {
            const missing = stack.reverse().map((c) => pairs[c]).join("");
            const newInner = inner.replace(/\s+$/, "") + missing;
            const fixed = lines[i].slice(0, p.start + 1) + newInner + lines[i].slice(p.start + p.text.length - 1);
            return {
              id: "mini-missing", line: i, stop: true,
              html: `On line ${i + 1}, inside the quotes, a bracket is opened but not closed. Add ${code_(missing)}: ${code_(p.text[0] + newInner + p.text[0])}`,
              fix: replaceLine(code, i, fixed),
            };
          }
        }
      }
    },

    // ( and ) outside the quotes
    function parens(code) {
      const lines = code.split("\n");
      let depth = 0, openLine = -1;
      const isNewStatement = (l) => /^\s*(_?\$:|setcpm|setcps|samples\()/.test(l);
      for (let i = 0; i < lines.length; i++) {
        if (depth > 0 && isNewStatement(lines[i])) {
          // the previous statement never closed its brackets: add them at its last code line
          let j = i - 1;
          while (j > openLine && !codeOnly(lines[j]).trim() && !scanLine(lines[j]).some((p) => p.type === "str")) j--;
          return missingParens(code, j, depth);
        }
        for (const p of scanLine(lines[i])) {
          if (p.type !== "code") continue;
          for (let k = 0; k < p.text.length; k++) {
            if (p.text[k] === "(") { if (depth === 0) openLine = i; depth++; }
            else if (p.text[k] === ")") {
              depth--;
              if (depth < 0) {
                const col = p.start + k;
                return {
                  id: "paren-extra", line: i, stop: true,
                  html: `On line ${i + 1} there's a ${code_(")")} too many.`,
                  fix: replaceLine(code, i, lines[i].slice(0, col) + lines[i].slice(col + 1)),
                };
              }
            }
          }
        }
      }
      if (depth > 0) {
        let j = lines.length - 1;
        while (j > 0 && !lines[j].trim()) j--;
        return missingParens(code, j, depth);
      }
    },

    // $ without the colon: "$ s("bd")"
    function dollarColon(code) {
      const lines = code.split("\n");
      const i = lines.findIndex((l) => /^\s*\$(?!:)\s*\S/.test(l));
      if (i < 0) return;
      return {
        id: "dollar-colon", line: i,
        html: `On line ${i + 1}, a layer starts with ${code_("$:")} — a dollar sign <b>and</b> a colon.`,
        fix: replaceLine(code, i, lines[i].replace(/^(\s*)\$\s*/, "$1$: ")),
      };
    },

    // .room(0,5) — decimal comma (common on Turkish and European keyboards)
    function decimalComma(code) {
      const re = new RegExp(`(\\.|\\b)(${SINGLE_NUMBER.join("|")})\\(\\s*(\\d+),(\\d+)\\s*\\)`);
      const lines = code.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const m = re.exec(codeOnly(lines[i]));
        if (!m) continue;
        const good = `${m[2]}(${m[3]}.${m[4]})`;
        return {
          id: "decimal-comma", line: i,
          html: `On line ${i + 1}, ${code_(`${m[2]}(${m[3]},${m[4]})`)} uses a comma. In code, decimals use a dot: ${code_(good)}. A comma means "two separate numbers".`,
          fix: replaceLine(code, i, lines[i].replace(`${m[2]}(${m[3]},${m[4]})`, `${m[2]}(${m[3]}.${m[4]})`)),
        };
      }
    },

    // every(4 fast(2)) — missing comma between the two parts
    function missingComma(code) {
      const lines = code.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const m = /\.(every|firstOf|lastOf|sometimesBy|someCyclesBy|chunk|off|euclid)\(\s*([\d.]+|"[^"]*"|'[^']*')\s+(?=[a-zA-Z(x])/.exec(lines[i]);
        if (!m) continue;
        const fixed = lines[i].replace(m[0], `.${m[1]}(${m[2]}, `);
        return {
          id: "missing-comma", line: i,
          html: `On line ${i + 1}, ${code_(m[1] + "()")} needs a comma between its two parts, like ${code_(`.${m[1]}(${m[2]}, …)`)}.`,
          fix: replaceLine(code, i, fixed),
        };
      }
    },

    // s("bd") room(0.5)  or  a new line starting with room(0.5) — missing dot
    function missingDot(code, ctx) {
      const lines = code.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const c = codeOnly(lines[i]);
        const m = /\)\s+([a-zA-Z]\w*)\s*\(/.exec(c);
        if (m && !STARTERS.has(m[1])) {
          const col = lines[i].indexOf(m[0]);
          const fixed = lines[i].slice(0, col + 1) + "." + lines[i].slice(col + 1).replace(/^\s+/, "");
          return {
            id: "missing-dot", line: i,
            html: `On line ${i + 1}, put a dot before ${code_(m[1])}: ${code_(`.${m[1]}(…)`)}. The dot joins an instruction to the pattern before it.`,
            fix: replaceLine(code, i, fixed),
          };
        }
        // method on its own line without a dot, right after a line that ends with ")"
        const start = /^(\s*)([a-zA-Z]\w*)\s*\(/.exec(lines[i]);
        if (start && i > 0 && !STARTERS.has(start[2]) && isMethodName(start[2], ctx) && /\)\s*$/.test(codeOnly(lines[i - 1]))) {
          return {
            id: "missing-dot", line: i,
            html: `Line ${i + 1} starts with ${code_(start[2] + "(")} but has no dot in front. To add it to the pattern above, write ${code_("." + start[2] + "(…)")}.`,
            fix: replaceLine(code, i, lines[i].replace(/^(\s*)/, "$1.")),
          };
        }
      }
    },

    // fsat(2), Room(0.5), S("bd") — misspelled function names
    function unknownFunction(code, ctx) {
      if (!ctx.functions) return;
      const lines = code.split("\n");
      for (let i = 0; i < lines.length; i++) {
        for (const p of scanLine(lines[i])) {
          if (p.type !== "code") continue;
          const re = /(^|[^\w$.])(\.?)([a-zA-Z_]\w*)\s*\(/g;
          let m;
          while ((m = re.exec(p.text))) {
            const name = m[3];
            if (ctx.functions.has(name)) continue;
            if (/^(x|p|pat|function|if|for|while|return)$/.test(name)) continue;
            const guess = closest(name, [...ctx.functions].filter((f) => !f.startsWith("_")), COMMON_FUNCTIONS);
            const col = p.start + m.index + m[1].length + m[2].length;
            const fixed = guess ? lines[i].slice(0, col) + guess + lines[i].slice(col + name.length) : null;
            return {
              id: "unknown-function", line: i,
              html: guess
                ? `On line ${i + 1}, I don't know ${code_(name)}. Did you mean ${code_(guess)}?` + (guess.toLowerCase() === name.toLowerCase() ? " Capital and small letters matter in code." : "")
                : `On line ${i + 1}, I don't know the word ${code_(name)}. Check the spelling, or look it up in the lessons.`,
              fix: fixed && replaceLine(code, i, fixed),
            };
          }
        }
      }
    },

    // every(4, revv) — a misspelled word without brackets, reported by the error "revv is not defined"
    function notDefined(code, ctx) {
      const m = /(\w+) is not defined/.exec(String(ctx.error && ctx.error.message));
      if (!m || !ctx.functions) return;
      const word = m[1];
      const lines = code.split("\n");
      const i = lines.findIndex((l) => new RegExp(`\\b${word}\\b`).test(codeOnly(l)));
      const guess = closest(word, [...ctx.functions].filter((f) => !f.startsWith("_")), COMMON_FUNCTIONS);
      return {
        id: "not-defined", line: i,
        html: guess
          ? `${i >= 0 ? `On line ${i + 1}, ` : ""}I don't know ${code_(word)}. Did you mean ${code_(guess)}?`
          : `${i >= 0 ? `On line ${i + 1}, ` : ""}I don't know the word ${code_(word)}. If it's a sound or a note, it needs to be inside quotes: ${code_(`"${word}"`)}.`,
        fix: guess && i >= 0 ? replaceLine(code, i, lines[i].replace(new RegExp(`\\b${word}\\b`), guess)) : null,
      };
    },

    // s("bdx"), s("c e g") — unknown sound names, or notes written with s()
    function unknownSound(code, ctx) {
      const lines = code.split("\n");
      for (let i = 0; i < lines.length; i++) {
        const re = /(?:^|[^\w])(s|sound)\(\s*(["'`])([^"'`]*)\2/g;
        let m;
        while ((m = re.exec(lines[i]))) {
          // "_" on its own stretches a step ("bd _ _"), but inside a name it's part of it ("big_kick")
          const words = m[3].split(/[\s\[\]<>{}(),*/!?|@~.^-]+/).map((w) => w.replace(/:.*$/, "")).filter((w) => /^[a-zA-Z]/.test(w));
          if (!words.length) continue;
          if (words.every((w) => NOTE_RE.test(w))) {
            return {
              id: "notes-in-s", line: i,
              html: `On line ${i + 1}, ${code_(m[3])} look like musical notes. ${code_("s()")} is for sound names — for notes, use ${code_(`note("${m[3]}")`)} (add ${code_('.s("piano")')} to choose an instrument).`,
              fix: replaceLine(code, i, lines[i].replace(`${m[1]}(${m[2]}${m[3]}${m[2]}`, `note(${m[2]}${m[3]}${m[2]}`)),
            };
          }
          if (!ctx.sounds) continue;
          for (const w of words) {
            if (ctx.sounds.has(w) || ctx.sounds.has(w.toLowerCase()) && w === w.toLowerCase()) continue;
            const guess = closest(w, [...ctx.sounds].filter((x) => !x.includes("_")), ctx.preferredSounds || []);
            const fixed = guess && lines[i].replace(new RegExp(`(["'\`][^"'\`]*?)\\b${w}\\b`), `$1${guess}`);
            return {
              id: "unknown-sound", line: i,
              html: guess
                ? `On line ${i + 1}, there's no sound called ${code_(w)}. Did you mean ${code_(guess)}?`
                : `On line ${i + 1}, there's no sound called ${code_(w)}. Pick a name from the Sound library, or add your own sound.`,
              fix: fixed && fixed !== lines[i] ? replaceLine(code, i, fixed) : null,
            };
          }
        }
      }
    },

    // Two patterns, no $: — only the last one plays
    function onlyLastPlays(code) {
      if (/^\s*_?\$:/m.test(code)) return;
      const lines = code.split("\n");
      const starts = [];
      for (let i = 0; i < lines.length; i++) {
        if (/^\s*(s|sound|note|n|stack|cat|seq)\s*\(/.test(lines[i])) starts.push(i);
      }
      if (starts.length < 2) return;
      let fixed = code;
      for (const i of starts) fixed = replaceLine(fixed, i, fixed.split("\n")[i].replace(/^(\s*)/, "$1$: "));
      return {
        id: "only-last-plays", line: starts[0],
        html: `You have ${starts.length} patterns, but only the <b>last one</b> plays. Start each one with ${code_("$:")} so they all play together.`,
        fix: fixed,
      };
    },

    // Runs fine but makes no sound
    function silent(code, ctx) {
      if (!ctx.pattern || ctx.error) return;
      let n = 0;
      try { n = ctx.pattern.queryArc(0, 4).filter((h) => h.hasOnset && h.hasOnset()).length; } catch { return; }
      if (n > 0) {
        let loud = true;
        try { loud = ctx.pattern.queryArc(0, 4).some((h) => !h.value || typeof h.value !== "object" || h.value.gain === undefined || h.value.gain > 0); } catch {}
        if (loud) return;
        return { id: "silent-gain", line: -1, html: `Everything has ${code_("gain(0)")}, which is silent. Try ${code_("gain(0.8)")}.`, fix: code.replace(/gain\(\s*0\s*\)/g, "gain(0.8)") };
      }
      return {
        id: "silent", line: -1,
        html: `Your code runs, but nothing plays in the first 4 cycles. Are all the steps rests (${code_("~")})? Did ${code_(".degradeBy()")} or ${code_("?")} remove everything?`,
        fix: null,
      };
    },
  ];

  function isMethodName(name, ctx) {
    return COMMON_FUNCTIONS.includes(name) || (ctx.methods && ctx.methods.has(name));
  }

  function missingParens(code, lineIdx, depth) {
    const lines = code.split("\n");
    const parts = scanLine(lines[lineIdx]);
    const comment = parts.find((p) => p.type === "comment");
    const body = comment ? lines[lineIdx].slice(0, comment.start) : lines[lineIdx];
    const trail = body.match(/\s*$/)[0];
    const fixedLine = body.slice(0, body.length - trail.length) + ")".repeat(depth) + trail + (comment ? comment.text : "");
    return {
      id: "paren-missing", line: lineIdx, stop: true,
      html: `On line ${lineIdx + 1}, ${depth === 1 ? "a bracket is" : depth + " brackets are"} opened but not closed. Every ${code_("(")} needs a ${code_(")")}.`,
      fix: replaceLine(code, lineIdx, fixedLine),
    };
  }

  /* ---------------- TidalCycles -> TidalSteps (simple cases) ---------------- */
  const SYNTH_BACK = { supersaw: "sawtooth", supersquare: "square", superpiano: "piano" };

  function fromTidal(code) {
    // join continuation lines (indented, or starting with # or $) to the statement above
    const out = [];
    for (const raw of code.split("\n")) {
      const line = raw.replace(/--(.*)$/, (_, c) => `//${c}`);
      if (out.length && /^\s+\S|^\s*[#$|]/.test(line) && !/^\s*(\/\/|\$:)/.test(line) && out[out.length - 1].trim()) out[out.length - 1] += " " + line.trim();
      else out.push(line);
    }
    try {
      return out.map(convertTidalLine).join("\n");
    } catch {
      return null;
    }
  }

  function convertTidalLine(line) {
    const ci = line.indexOf("//");
    const comment = ci >= 0 ? line.slice(ci) : "";
    let body = (ci >= 0 ? line.slice(0, ci) : line).trim();
    if (!body) return line;
    if (/^hush$/.test(body)) return "// hush — press Stop to silence everything" + (comment ? " " + comment : "");
    let m;
    if ((m = /^setcps\s*\(?\s*([^)]*)\)?$/.exec(body))) return `setcps(${m[1].trim()})` + (comment ? " " + comment : "");
    if ((m = /^\$:\s*(.*)$/.exec(body))) return line; // already TidalSteps
    if ((m = /^d\d+\s*\$\s*(.*)$/.exec(body))) body = m[1];
    else if (!/^(s|sound|n|note)\s+"/.test(body)) return line; // leave other lines alone
    return "$: " + convertTidalExpr(body) + (comment ? " " + comment : "");
  }

  // splits at top level (outside quotes/brackets)
  function splitTop(str, sep) {
    const parts = [];
    let depth = 0, quote = null, last = 0;
    for (let i = 0; i < str.length; i++) {
      const c = str[i];
      if (quote) { if (c === quote) quote = null; continue; }
      if (c === '"') { quote = c; continue; }
      if (c === "(" || c === "[") depth++;
      else if (c === ")" || c === "]") depth--;
      else if (depth === 0 && str.startsWith(sep, i)) { parts.push(str.slice(last, i)); last = i + sep.length; i += sep.length - 1; }
    }
    parts.push(str.slice(last));
    return parts.map((p) => p.trim());
  }

  function convertTidalExpr(expr) {
    const chain = splitTop(expr, "$");
    const core = chain.pop();
    const [base, ...effects] = splitTop(core, "#");
    let out = convertCall(base, true);
    for (const e of effects) {
      const m = /^([a-zA-Z]\w*)\s+(.+)$/.exec(e);
      if (!m) throw new Error("effect");
      let v = convertArg(m[2]);
      if ((m[1] === "s" || m[1] === "sound") && SYNTH_BACK[m[2].replace(/"/g, "")]) v = `"${SYNTH_BACK[m[2].replace(/"/g, "")]}"`;
      out += `.${m[1] === "cutoff" ? "lpf" : m[1] === "resonance" ? "lpq" : m[1]}(${v})`;
    }
    for (const t of chain.reverse()) {
      const parts = tokens(t);
      if (!parts.length) continue;
      out += `.${parts[0]}(${parts.slice(1).map(convertArg).join(", ")})`;
    }
    return out;
  }

  function convertCall(str, isBase) {
    const parts = tokens(str);
    if (isBase && parts.length === 2 && /^"/.test(parts[1])) return `${parts[0]}(${parts[1]})`;
    if (isBase && parts.length === 2 && /^\(/.test(parts[1])) {
      // n (scale "major" "0 2 4")
      const inner = tokens(parts[1].slice(1, -1));
      if (inner[0] === "scale") return `${parts[0]}(${inner[2]}).scale("C:${inner[1].replace(/"/g, "")}")`;
    }
    if (parts.length === 1) return parts[0];
    return `${parts[0]}(${parts.slice(1).map(convertArg).join(", ")})`;
  }

  function convertArg(a) {
    a = a.trim();
    if (/^\(.*\)$/.test(a)) {
      const inner = a.slice(1, -1).trim();
      if (/^#/.test(inner)) { const [, name, val] = /^#\s*(\w+)\s+(.+)$/.exec(inner); return `x => x.${name}(${convertArg(val)})`; }
      if (/^[\d.\s/*+-]+$/.test(inner)) return inner;
      return convertCall(inner, false);
    }
    return a;
  }

  function tokens(str) {
    const out = [];
    let cur = "", depth = 0, quote = null;
    for (const c of str.trim()) {
      if (quote) { cur += c; if (c === quote) quote = null; continue; }
      if (c === '"') { quote = c; cur += c; continue; }
      if (c === "(") depth++;
      if (c === ")") depth--;
      if (/\s/.test(c) && depth === 0) { if (cur) out.push(cur); cur = ""; continue; }
      cur += c;
    }
    if (cur) out.push(cur);
    return out;
  }

  /* ---------------- main ---------------- */
  function diagnose(code, ctx = {}) {
    const hints = [];
    for (const rule of RULES) {
      let r;
      try { r = rule(code, ctx); } catch (e) { r = null; }
      if (!r) continue;
      for (const h of [].concat(r)) {
        if (h.fix === code) h.fix = null;
        hints.push(h);
      }
      // syntax problems hide everything after them, so stop at the first one
      if (hints.some((h) => h.stop)) break;
      if (hints.length >= 3) break;
    }
    // put the hint about the word the error complains about first
    const m = /(\w+) is not (?:a function|defined)|sound (\S+?)(?::\d+)* not found/.exec(String(ctx.error && ctx.error.message));
    const word = m && (m[1] || m[2]);
    if (word) hints.sort((a, b) => (b.html.includes(`>${word}<`) ? 1 : 0) - (a.html.includes(`>${word}<`) ? 1 : 0));
    return hints.map(({ stop, ...h }) => h);
  }

  const api = { diagnose, fromTidal, RULES };
  if (typeof window !== "undefined") window.CodeDoctor = api;
  if (typeof module !== "undefined") module.exports = api;
})();
