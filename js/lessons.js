/*
 * TidalSteps curriculum
 * ---------------------
 * Every lesson is a plain object. To add or change a lesson you only need to edit this file.
 * See CONTRIBUTING.md for the full format. Quick reference:
 *
 *   id        unique short name (used to save progress)
 *   chapter   chapter title shown in the sidebar
 *   title     lesson title
 *   body      HTML explanation. Write [[word]] or [[shown text|word]] to link a glossary word.
 *   code      the starting code in the editor
 *   tidal     the same idea written in TidalCycles (Haskell) syntax
 *   tidalNote optional one-line explanation of the Tidal version
 *   goal      the challenge, in one or two sentences (HTML)
 *   hints     list of hints, revealed one at a time (HTML)
 *   check(ctx) returns true when the challenge is solved, or a short friendly message when it is not.
 *
 * ctx (what check() receives):
 *   ctx.code              the learner's code (comments removed)
 *   ctx.events(from, to)  sounds that start between cycle `from` and `to` (default 0..1).
 *                         Each item: { value: {s, note, n, ...}, begin, end }
 *   ctx.sounds(from, to)  a Set of the sound names (s) that play in that span
 *   ctx.strings()         every "quoted" piece of text in the code
 */

window.GLOSSARY = {
  cycle: "One loop of your music. Everything you write is squeezed into one cycle, and the cycle repeats forever. By default one cycle lasts about 2 seconds.",
  pattern: "A recipe for when sounds should happen. Tidal reads your pattern and keeps playing it, cycle after cycle.",
  sample: "A short recorded sound, like a drum hit or a voice. Tidal comes with hundreds of them.",
  "mini-notation": "The little language inside the quotes, like \"bd sd hh\". Spaces, brackets and symbols in it describe rhythm.",
  step: "One slot in a pattern. \"bd sd hh sd\" has four steps, so each one gets a quarter of the cycle.",
  rest: "A step where nothing plays, written with ~ (a wave sign, called tilde).",
  layer: "One pattern playing on top of others. Drums, bass and melody are usually separate layers.",
  synth: "A sound made by electronics instead of a recording. Its pitch can be anything you like.",
  note: "A musical pitch, written as a letter from a to g, optionally with a number for how high (c3 is lower than c5).",
  scale: "A set of notes that sound good together. If you only use notes from one scale, nothing sounds wrong.",
  effect: "Something that changes how a sound sounds: echo, space, volume, brightness…",
  function: "A word followed by brackets, like fast(2). It tells Tidal to do something to your pattern.",
  method: "A function you attach with a dot, like .fast(2). You can chain as many as you like.",
  euclidean: "A way to spread a number of hits as evenly as possible over a number of steps. Many traditional rhythms from around the world are euclidean.",
  cpm: "Cycles per minute — how fast the music goes. More cycles per minute means faster music.",
};

window.LESSONS = [
  /* ------------------------------------------------------------------ */
  {
    id: "first-sound",
    chapter: "1 · First sounds",
    title: "Hello, sound!",
    body: `
      <p>Welcome! You are going to make music by typing short lines of text. No experience needed — we'll go one small step at a time.</p>
      <p>The box below has one line of code in it:</p>
      <p><code>s("bd")</code></p>
      <ul>
        <li><code>s</code> means <b>sound</b>.</li>
        <li>Inside the quotes is the name of the sound. <code>bd</code> is a <b>bass drum</b>.</li>
      </ul>
      <p>Press the green <b>▶ Play</b> button. You'll hear a kick drum, once per [[cycle]], over and over. Press <b>■ Stop</b> to stop it.</p>
      <div class="tip">Music doesn't play until you press Play. Whenever you change the code, press Play again to hear the change — the music won't stop, it just updates.</div>
    `,
    code: `s("bd")`,
    tidal: `d1 $ s "bd"`,
    tidalNote: "In Tidal, d1 is a channel (you have d1, d2, d3…) and $ means “play this”.",
    goal: `Swap <code>bd</code> for another sound. Try <code>sd</code> (snare drum), <code>hh</code> (hi-hat) or <code>cp</code> (clap). You can also click any name in the Sound library on the right to hear it first.`,
    hints: [
      `Only change the letters inside the quotes, like this: <code>s("cp")</code>`,
      `Keep the quotes and brackets exactly as they are.`,
    ],
    check(ctx) {
      const s = [...ctx.sounds()];
      if (!s.length) return "I can't hear anything yet — is there a sound name inside the quotes?";
      if (s.every((x) => x === "bd")) return "That's still the bass drum. Change bd to another name, like cp.";
      return true;
    },
  },

  {
    id: "sequence",
    chapter: "1 · First sounds",
    title: "A row of sounds",
    body: `
      <p>Put several sound names inside the quotes, separated by spaces, and they play one after another:</p>
      <p><code>s("bd sd hh sd")</code></p>
      <p>Here's the important idea: <b>everything inside the quotes fits into one [[cycle]]</b>. Four sounds → each gets a quarter of the cycle. Eight sounds → each gets an eighth, so they play faster.</p>
      <p>Each slot is called a [[step]]. Watch the picture under the editor: each coloured box is one sound, and the white line shows where you are in the cycle.</p>
      <ul class="try">
        <li>Add a fifth sound at the end and listen to everything squeeze closer together.</li>
      </ul>
    `,
    code: `s("bd sd hh sd")`,
    tidal: `d1 $ s "bd sd hh sd"`,
    goal: `Make a pattern with <b>at least 6</b> sounds in one cycle.`,
    hints: [
      `Just keep adding names with spaces between them.`,
      `For example: <code>s("bd hh sd hh bd bd sd hh")</code>`,
    ],
    check(ctx) {
      const n = ctx.events().length;
      if (n >= 6) return true;
      return `I count ${n} sound${n === 1 ? "" : "s"} per cycle. Add ${6 - n} more!`;
    },
  },

  {
    id: "rest",
    chapter: "1 · First sounds",
    title: "Silence is part of music",
    body: `
      <p>A rhythm needs gaps. Write a <code>~</code> (a little wave, called a tilde) to leave a [[step]] empty — a [[rest]].</p>
      <p><code>s("bd ~ sd ~")</code></p>
      <p>That's still four steps, but only two of them make a sound. The gaps make the beat feel like it's breathing.</p>
      <div class="tip">On most keyboards ~ is next to the 1 key or on the key below Esc, with Shift. On a Turkish Q keyboard it's <b>AltGr + Ü</b>.</div>
    `,
    code: `s("bd ~ sd ~")`,
    tidal: `d1 $ s "bd ~ sd ~"`,
    goal: `Make an 8-step pattern that uses <b>at least two rests</b> (<code>~</code>).`,
    hints: [
      `Count the items inside the quotes: sounds and ~ both count as steps.`,
      `For example: <code>s("bd ~ ~ sd bd ~ sd ~")</code>`,
    ],
    check(ctx) {
      const mini = ctx.strings().join(" ");
      const tildes = (mini.match(/~/g) || []).length;
      const steps = mini.trim().split(/\s+/).filter(Boolean).length;
      if (steps < 8) return `I count ${steps} steps. Make it 8 — sounds and ~ both count.`;
      if (tildes < 2) return "Add at least two ~ to make some gaps.";
      if (!ctx.events().length) return "Now it's all silence! Keep at least one sound.";
      return true;
    },
  },

  {
    id: "repeat",
    chapter: "1 · First sounds",
    title: "Repeat with *",
    body: `
      <p>Typing <code>hh hh hh hh hh hh hh hh</code> gets boring. Instead, write <code>hh*8</code>: “hi-hat, eight times, squeezed into this step”.</p>
      <p><code>s("bd*2 hh*4")</code></p>
      <p>This has two steps. The first step plays <code>bd</code> twice; the second plays <code>hh</code> four times. Watch the boxes in the picture get smaller.</p>
    `,
    code: `s("bd*2 hh*4")`,
    tidal: `d1 $ s "bd*2 hh*4"`,
    goal: `Make the hi-hat (<code>hh</code>) play <b>16 times</b> in one cycle.`,
    hints: [
      `If <code>hh*8</code> is the only step, it fills the whole cycle with 8 hi-hats.`,
      `<code>s("hh*16")</code> does it — or try two steps of <code>hh*8</code>.`,
    ],
    check(ctx) {
      const n = ctx.events().filter((e) => e.value.s === "hh").length;
      if (n >= 16) return true;
      return `The hi-hat plays ${n} time${n === 1 ? "" : "s"} per cycle — we want 16.`;
    },
  },

  /* ------------------------------------------------------------------ */
  {
    id: "groups",
    chapter: "2 · Rhythm shapes",
    title: "Groups with [ ]",
    body: `
      <p>Square brackets put several sounds <b>inside one step</b>:</p>
      <p><code>s("bd [sd sd] hh [hh hh hh]")</code></p>
      <p>There are still four steps. But step 2 is split in two, and step 4 is split in three. This is how you make fast fills and swingy rhythms.</p>
      <ul class="try">
        <li>Try <code>[bd bd bd bd]</code> as one step.</li>
        <li>You can even put brackets inside brackets: <code>[sd [hh hh]]</code></li>
      </ul>
    `,
    code: `s("bd [sd sd] hh [hh hh hh]")`,
    tidal: `d1 $ s "bd [sd sd] hh [hh hh hh]"`,
    goal: `Write a pattern where one step is split into <b>four or more</b> sounds using <code>[ ]</code>.`,
    hints: [
      `Start from <code>s("bd sd bd sd")</code> and replace one of the steps with a group like <code>[sd sd sd sd]</code>.`,
    ],
    check(ctx) {
      const mini = ctx.strings().join(" ");
      if (!/\[\s*[^\s\[\]]+\s+[^\s\[\]]+\s+[^\s\[\]]+\s+[^\s\[\]]+/.test(mini)) return "Put at least four names inside one pair of [ ].";
      if (!ctx.events().length) return "I can't hear anything — check your sound names.";
      return true;
    },
  },

  {
    id: "alternate",
    chapter: "2 · Rhythm shapes",
    title: "Take turns with < >",
    body: `
      <p>Angle brackets pick <b>one item per cycle</b>, taking turns:</p>
      <p><code>s("bd sd bd &lt;sd cp&gt;")</code></p>
      <p>On the first [[cycle]] the last step is <code>sd</code>, on the second it's <code>cp</code>, then back to <code>sd</code>… This is how you stop a loop from sounding too repetitive.</p>
      <p>Square brackets <code>[ ]</code> squeeze things <i>into</i> a step. Angle brackets <code>&lt; &gt;</code> spread them <i>across</i> cycles.</p>
    `,
    code: `s("bd sd bd <sd cp>")`,
    tidal: `d1 $ s "bd sd bd <sd cp>"`,
    goal: `Use <code>&lt; &gt;</code> with <b>three</b> different sounds inside, so the pattern changes over three cycles.`,
    hints: [
      `Like this: <code>&lt;sd cp hh&gt;</code>`,
    ],
    check(ctx) {
      const mini = ctx.strings().join(" ");
      if (!/<\s*[^\s<>]+\s+[^\s<>]+\s+[^\s<>]+/.test(mini)) return "Put three names inside < >.";
      const sig = (c) => ctx.events(c, c + 1).map((e) => e.value.s).join(",");
      if (sig(0) === sig(1) || sig(1) === sig(2)) return "The cycles still sound the same — use different sounds inside < >.";
      return true;
    },
  },

  {
    id: "euclid",
    chapter: "2 · Rhythm shapes",
    title: "Rhythms from around the world",
    body: `
      <p>Here's a magic trick: <code>bd(3,8)</code> means “play 3 bass drums, spread as evenly as possible over 8 steps”.</p>
      <p><code>s("bd(3,8)")</code></p>
      <p>These are called [[euclidean]] rhythms. Lots of traditional rhythms work like this — <code>(3,8)</code> is the Cuban <i>tresillo</i>, <code>(5,8)</code> is the <i>cinquillo</i>, <code>(7,16)</code> appears in Brazilian samba.</p>
      <ul class="try">
        <li>Try <code>(5,8)</code>, <code>(3,4)</code>, <code>(7,16)</code>, <code>(9,16)</code>.</li>
        <li>Combine: <code>s("bd(3,8) cp(2,5)")</code></li>
      </ul>
    `,
    code: `s("bd(3,8)")`,
    tidal: `d1 $ s "bd(3,8)"`,
    goal: `Make a beat with <b>two different sounds</b> that <b>both</b> use a <code>(hits,steps)</code> rhythm.`,
    hints: [
      `Two steps, each with its own rhythm: <code>s("bd(3,8) hh(5,8)")</code>`,
    ],
    check(ctx) {
      const mini = ctx.strings().join(" ");
      const n = (mini.match(/\w[\w:]*\s*\(\s*\d+\s*,\s*\d+/g) || []).length;
      if (n < 2) return "Give two different sounds their own (hits,steps).";
      if (ctx.sounds().size < 2) return "Use two different sound names.";
      return true;
    },
  },

  {
    id: "variations",
    chapter: "2 · Rhythm shapes",
    title: "Sound variations with :",
    body: `
      <p>Most sounds come in a family of variations. Add a colon and a number to pick one:</p>
      <p><code>s("hh:0 hh:1 hh:2 hh:3")</code></p>
      <p><code>:0</code> is the first variation (computers start counting at 0). Try different numbers with <code>bd</code>, <code>sd</code> or <code>arpy</code> — you'll find a whole kit hidden inside each name.</p>
    `,
    code: `s("hh:0 hh:1 hh:2 hh:3")`,
    tidal: `d1 $ s "hh:0 hh:1 hh:2 hh:3"`,
    goal: `Now explore a different sound: make a pattern that uses <b>two variations of a sound that isn't hh</b> — for example <code>bd:0</code> and <code>bd:3</code>.`,
    hints: [
      `Example: <code>s("bd:0 sd bd:3 sd")</code>`,
      `Fun ones to explore: <code>arpy:0</code> to <code>arpy:10</code>, <code>numbers:0</code> to <code>numbers:8</code>`,
    ],
    check(ctx) {
      const byName = {};
      for (const e of ctx.events()) {
        const s = e.value.s;
        if (!s || s === "hh") continue;
        const n = e.value.n ?? 0;
        (byName[s] ||= new Set()).add(n);
      }
      if (Object.values(byName).some((set) => set.size >= 2)) return true;
      return "Use one name (not hh) twice with different numbers after a colon, like sd:1 and sd:4.";
    },
  },

  /* ------------------------------------------------------------------ */
  {
    id: "layers",
    chapter: "3 · Layers",
    title: "Play several patterns at once",
    body: `
      <p>Real music has [[layer|layers]]: a kick drum, a clap, some hi-hats, all at the same time. Start each line with <code>$:</code> and every line plays together:</p>
      <p><code>$: s("bd*4")</code><br><code>$: s("~ cp ~ cp")</code><br><code>$: s("hh*8")</code></p>
      <p>Each line is its own [[pattern]] with its own rhythm. That's how you build up a groove: one layer at a time.</p>
      <div class="tip">Want to quickly mute a line? Put <code>//</code> at its start. Everything after <code>//</code> is ignored — it's called a comment. Delete the <code>//</code> to bring it back.</div>
    `,
    code: `$: s("bd*4")
$: s("~ cp ~ cp")
$: s("hh*8")`,
    tidal: `d1 $ s "bd*4"
d2 $ s "~ cp ~ cp"
d3 $ s "hh*8"`,
    tidalNote: "In Tidal each layer gets its own channel: d1, d2, d3…",
    goal: `Add a <b>fourth layer</b> with a sound we haven't used here yet (try <code>arpy</code>, <code>casio</code> or <code>tabla</code>).`,
    hints: [
      `Add a new line that starts with <code>$:</code>`,
      `For example: <code>$: s("~ arpy ~ arpy:3")</code>`,
    ],
    check(ctx) {
      const lines = (ctx.code.match(/^\s*\$:/gm) || []).length;
      if (lines < 4) return `I see ${lines} layer${lines === 1 ? "" : "s"}. Add a new line starting with $:`;
      const s = ctx.sounds(0, 2);
      const fresh = [...s].filter((x) => !["bd", "cp", "hh"].includes(x));
      if (!fresh.length) return "Use a new sound in your fourth layer — not bd, cp or hh.";
      return true;
    },
  },

  /* ------------------------------------------------------------------ */
  {
    id: "notes",
    chapter: "4 · Melody",
    title: "Playing notes",
    body: `
      <p>Drums are great, but let's make a tune. Use <code>note</code> instead of <code>s</code>, and write musical [[note|notes]] with the letters <code>a b c d e f g</code>:</p>
      <p><code>note("c e g e")</code></p>
      <p>Add a number to choose how high or low: <code>c2</code> is low, <code>c4</code> is in the middle, <code>c6</code> is high. Everything you learned still works — rests, <code>*</code>, <code>[ ]</code>, <code>&lt; &gt;</code>.</p>
      <ul class="try">
        <li><code>note("c4 e4 g4 &lt;b4 c5&gt;")</code></li>
        <li>Sharps and flats: <code>c#4</code> or <code>eb4</code></li>
      </ul>
    `,
    code: `note("c e g e")`,
    tidal: `d1 $ note "c e g e" # s "superpiano"`,
    tidalNote: "In Tidal you also need to choose an instrument with # s — superpiano is built into SuperDirt.",
    goal: `Write a melody that uses <b>at least 5 different notes</b> (across one or a few cycles).`,
    hints: [
      `Use more letters: <code>note("c d e f g")</code>`,
      `Or spread them over cycles: <code>note("c e &lt;g a b&gt; e")</code>`,
    ],
    check(ctx) {
      const notes = new Set(ctx.events(0, 4).map((e) => String(e.value.note ?? e.value.n)));
      notes.delete("undefined");
      if (notes.size >= 5) return true;
      return `I hear ${notes.size} different note${notes.size === 1 ? "" : "s"}. Use ${5 - notes.size} more.`;
    },
  },

  {
    id: "synths",
    chapter: "4 · Melody",
    title: "Choose an instrument",
    body: `
      <p>You can add instructions to a pattern with a dot. This is called a [[method]]:</p>
      <p><code>note("c2 c3 eb2 g2").s("sawtooth")</code></p>
      <p>Read it as: “play these notes, <b>using</b> the sawtooth sound”. A sawtooth is a buzzy electronic [[synth]] — great for bass. Other built-in synths:</p>
      <ul>
        <li><code>sine</code> — soft and pure</li>
        <li><code>triangle</code> — gentle, like a flute</li>
        <li><code>square</code> — hollow, like an old video game</li>
        <li><code>sawtooth</code> — bright and buzzy</li>
      </ul>
      <p>You can also play notes with recorded sounds, like <code>.s("piano")</code> or <code>.s("arpy")</code>.</p>
    `,
    code: `note("c2 c3 eb2 g2").s("sawtooth")`,
    tidal: `d1 $ note "c2 c3 eb2 g2" # s "supersaw"`,
    tidalNote: "In Tidal, .s(…) becomes # s … — the # means “and also set this”. SuperDirt's synths have names like supersaw and supersquare.",
    goal: `Make <b>two layers</b>: a bass line played with one synth, and a higher melody played with a different synth.`,
    hints: [
      `Two lines, each starting with <code>$:</code>`,
      `<code>$: note("c2 g2").s("sawtooth")</code><br><code>$: note("c5 e5 g5 e5").s("square")</code>`,
    ],
    check(ctx) {
      const synths = ["sine", "triangle", "square", "sawtooth", "sin", "tri", "saw", "sqr", "supersaw", "piano"];
      const used = new Set(ctx.events(0, 2).map((e) => e.value.s).filter(Boolean));
      const layers = (ctx.code.match(/^\s*\$:/gm) || []).length;
      if (layers < 2) return "Write two lines, each starting with $:";
      if (used.size < 2) return "Give each layer a different .s(\"…\") sound.";
      if (![...used].some((x) => synths.includes(x)) && !ctx.events().some((e) => e.value.note !== undefined))
        return "Use note(\"…\") so your layers play pitches.";
      return true;
    },
  },

  {
    id: "scales",
    chapter: "4 · Melody",
    title: "Scales: no wrong notes",
    body: `
      <p>Not sure which notes sound good together? Let a [[scale]] choose for you. Use numbers instead of letters — <code>0</code> is the first note of the scale, <code>1</code> the next, and so on:</p>
      <p><code>n("0 2 4 &lt;6 7&gt;").scale("C:minor").s("triangle")</code></p>
      <p>Whatever numbers you type, they'll always land on notes from C minor, so it always sounds musical. Change the scale to change the mood:</p>
      <ul>
        <li><code>C:major</code> — happy, bright</li>
        <li><code>C:minor</code> — sad, serious</li>
        <li><code>D:dorian</code> — jazzy, mysterious</li>
        <li><code>E:phrygian</code> — dark, Spanish/Middle-Eastern flavour</li>
        <li><code>C:major pentatonic</code> — five notes, impossible to sound bad</li>
      </ul>
    `,
    code: `n("0 2 4 <6 7>").scale("C:minor").s("triangle")`,
    tidal: `d1 $ n (scale "minor" "0 2 4 <6 7>") # s "superpiano"`,
    tidalNote: "In Tidal, scale takes the scale name first and the numbers second.",
    goal: `Write your own number pattern (at least 6 steps) and play it in a scale <b>other than C minor</b>.`,
    hints: [
      `Change the text inside <code>.scale("…")</code>, e.g. <code>.scale("D:dorian")</code>`,
      `Numbers can go negative and above 7: <code>n("0 3 5 7 -1 4 2 9")</code>`,
    ],
    check(ctx) {
      const m = ctx.code.match(/\.scale\(\s*["'`]([^"'`]+)["'`]/);
      if (!m) return "Add .scale(\"…\") to your pattern.";
      if (/^\s*c\d?:minor\s*$/i.test(m[1])) return "Pick a different scale than C:minor.";
      if (ctx.events().length < 6) return "Make your pattern at least 6 steps long.";
      return true;
    },
  },

  /* ------------------------------------------------------------------ */
  {
    id: "space",
    chapter: "5 · Shape the sound",
    title: "Volume, space and echo",
    body: `
      <p>[[effect|Effects]] change how something sounds. Add them with a dot, just like <code>.s()</code>:</p>
      <ul>
        <li><code>.gain(0.5)</code> — volume. 1 is normal, 0.5 is quieter, 0 is silent.</li>
        <li><code>.room(0.8)</code> — reverb, like playing in a big hall. 0 to 1.</li>
        <li><code>.delay(0.5)</code> — echo. 0 to 1.</li>
        <li><code>.pan(0)</code> — left (0) to right (1).</li>
      </ul>
      <p>You can chain as many as you want:</p>
      <p><code>s("~ cp ~ cp").room(0.8).delay(0.3)</code></p>
    `,
    code: `$: s("bd*4")
$: s("~ cp ~ cp").room(0.8).delay(0.3)
$: s("hh*8").gain(0.4)`,
    tidal: `d1 $ s "bd*4"
d2 $ s "~ cp ~ cp" # room 0.8 # delay 0.3 # delaytime 0.25 # delayfeedback 0.5
d3 $ s "hh*8" # gain 0.4`,
    tidalNote: "In Tidal each effect is added with # instead of a dot.",
    goal: `Make the hi-hats go <b>left and right</b>: give <code>.pan()</code> a pattern, like <code>.pan("0 1")</code>.`,
    hints: [
      `Effects accept patterns too! The value can change every step.`,
      `<code>$: s("hh*8").gain(0.4).pan("0 1")</code>`,
    ],
    check(ctx) {
      const pans = new Set(ctx.events().map((e) => e.value.pan).filter((x) => x !== undefined));
      if (pans.size >= 2) return true;
      if (pans.size === 1) return "Nice! Now give pan more than one value, like .pan(\"0 1\").";
      return "Add .pan(\"0 1\") to one of your layers.";
    },
  },

  {
    id: "filter",
    chapter: "5 · Shape the sound",
    title: "Filters: dark and bright",
    body: `
      <p>A low-pass filter cuts away the high, bright part of a sound. Lower number = darker, muffled sound. Higher = brighter.</p>
      <p><code>note("c2*8").s("sawtooth").lpf(400)</code></p>
      <p>Now the fun part. Give the filter a pattern with <code>&lt; &gt;</code> and it changes each cycle:</p>
      <p><code>.lpf("&lt;300 600 1200 2400&gt;")</code></p>
      <p>This is the classic sound of electronic dance music: the same notes, getting brighter and brighter.</p>
      <div class="tip">Add <code>.lpq(10)</code> for a squelchy, resonant sound.</div>
    `,
    code: `note("c2*8").s("sawtooth").lpf(400)`,
    tidal: `d1 $ note "c2*8" # s "supersaw" # lpf 400`,
    goal: `Make the filter change over time — give <code>.lpf()</code> at least <b>3 different values</b>.`,
    hints: [
      `Use quotes and &lt; &gt; inside the brackets: <code>.lpf("&lt;300 800 2000&gt;")</code>`,
      `Or change it every step: <code>.lpf("300 600 1200 2400")</code>`,
    ],
    check(ctx) {
      const cut = new Set(ctx.events(0, 4).map((e) => e.value.cutoff ?? e.value.lpf).filter((x) => x !== undefined));
      if (cut.size >= 3) return true;
      return `Your filter uses ${cut.size} value${cut.size === 1 ? "" : "s"}. Give it at least 3 inside quotes.`;
    },
  },

  /* ------------------------------------------------------------------ */
  {
    id: "fast-slow",
    chapter: "6 · Transform patterns",
    title: "Faster and slower",
    body: `
      <p>Now we enter the <b>algorithmic</b> part: instead of writing every note, you give instructions that change a whole pattern.</p>
      <p><code>.fast(2)</code> plays a pattern twice as fast. <code>.slow(2)</code> plays it half as fast.</p>
      <p><code>note("c e g b").s("triangle").fast(2)</code></p>
      <p>And here's where it gets interesting — the speed itself can be a pattern:</p>
      <p><code>.fast("&lt;1 2 4&gt;")</code></p>
    `,
    code: `$: s("bd sd").fast(2)
$: note("c e g b").s("triangle").slow(2)`,
    tidal: `d1 $ fast 2 $ s "bd sd"
d2 $ slow 2 $ note "c e g b" # s "superpiano"`,
    tidalNote: "In Tidal, transformations go in front of the pattern, followed by $.",
    goal: `Use <code>.fast()</code> with a <b>pattern</b> (in quotes) so the speed changes from cycle to cycle.`,
    hints: [
      `<code>s("bd sd hh sd").fast("&lt;1 2&gt;")</code>`,
    ],
    check(ctx) {
      if (!/\.fast\(\s*["'`]/.test(ctx.code)) return "Put the value of .fast() in quotes, like .fast(\"<1 2>\").";
      const counts = [0, 1, 2, 3].map((c) => ctx.events(c, c + 1).length);
      if (new Set(counts).size < 2) return "The speed doesn't change yet — try different numbers inside < >.";
      return true;
    },
  },

  {
    id: "every",
    chapter: "6 · Transform patterns",
    title: "Backwards, and every now and then",
    body: `
      <p><code>.rev()</code> plays a pattern backwards.</p>
      <p><code>.every(4, rev)</code> means: “every 4th cycle, play it backwards”. The rest of the time it plays normally. This kind of instruction keeps a loop surprising.</p>
      <p><code>note("c d e g").s("square").every(4, rev)</code></p>
      <p>You can use other transformations inside <code>every</code>: <code>.every(3, fast(2))</code> doubles the speed every 3rd cycle.</p>
    `,
    code: `note("c d e g").s("square").every(4, rev)`,
    tidal: `d1 $ every 4 rev $ note "c d e g" # s "supersquare"`,
    goal: `Make a drum pattern that plays <b>twice as fast every 3rd cycle</b>.`,
    hints: [
      `Inside every, write <code>fast(2)</code> — without a dot.`,
      `<code>s("bd sd hh sd").every(3, fast(2))</code>`,
    ],
    check(ctx) {
      if (!/\.(every|firstOf|lastOf)\(/.test(ctx.code)) return "Use .every(3, …) on your pattern.";
      const counts = [0, 1, 2, 3, 4, 5].map((c) => ctx.events(c, c + 1).length);
      const max = Math.max(...counts), min = Math.min(...counts);
      if (max >= min * 2 && min > 0) return true;
      return "Not yet — use .every(3, fast(2)) so every 3rd cycle is twice as fast.";
    },
  },

  {
    id: "jux",
    chapter: "6 · Transform patterns",
    title: "Stereo magic with jux",
    body: `
      <p><code>.jux(rev)</code> is a TidalCycles favourite. It plays your pattern in the <b>left</b> speaker, and a <b>backwards</b> copy in the <b>right</b> speaker, at the same time.</p>
      <p><code>n("0 2 4 7 9").scale("C:minor").s("triangle").jux(rev)</code></p>
      <p>Put on headphones for this one! Try other transformations inside <code>jux</code>: <code>jux(fast(2))</code>, <code>jux(x =&gt; x.add(note(7)))</code>…</p>
    `,
    code: `n("0 2 4 7 9").scale("C:minor").s("triangle").jux(rev)`,
    tidal: `d1 $ jux rev $ n (scale "minor" "0 2 4 7 9") # s "superpiano"`,
    goal: `Use <code>.jux()</code> on a <b>drum</b> pattern.`,
    hints: [
      `<code>s("bd sd [~ bd] hh").jux(rev)</code>`,
    ],
    check(ctx) {
      if (!/\.jux\(/.test(ctx.code)) return "Add .jux(rev) to a pattern.";
      const drums = ctx.events().filter((e) => e.value.s && e.value.note === undefined);
      if (!drums.length) return "Try it on drums, like s(\"bd sd hh sd\").jux(rev).";
      return true;
    },
  },

  {
    id: "chance",
    chapter: "6 · Transform patterns",
    title: "A little bit of chance",
    body: `
      <p>Computers can roll dice. Let your music surprise you:</p>
      <ul>
        <li><code>hh?</code> — this step plays only half of the time.</li>
        <li><code>bd|sd|cp</code> — pick one of these at random, each time.</li>
        <li><code>.degradeBy(0.3)</code> — randomly drop 30% of all the sounds.</li>
        <li><code>.sometimes(x =&gt; x.speed(2))</code> — now and then, play some sounds at double pitch.</li>
      </ul>
      <p><code>s("hh*16?").gain(0.5)</code></p>
      <p>Every cycle will be a little different, forever. That's [[pattern|algorithmic]] music!</p>
    `,
    code: `$: s("bd [~ bd] sd [bd|cp]")
$: s("hh*16?").gain(0.5)`,
    tidal: `d1 $ s "bd [~ bd] sd [bd|cp]"
d2 $ s "hh*16?" # gain 0.5`,
    goal: `Add some randomness to a <b>melody</b>: use <code>?</code>, <code>|</code>, <code>.degradeBy()</code> or <code>.sometimes()</code> on a <code>note</code> or <code>n</code> pattern.`,
    hints: [
      `<code>$: note("c4 e4 g4 b4 c5*2?").s("triangle")</code>`,
      `<code>$: n("0 2 4 6 7 9").scale("D:dorian").s("sine").degradeBy(0.4)</code>`,
    ],
    check(ctx) {
      const melodic = ctx.code.split("\n").filter((l) => /\b(note|n)\(/.test(l));
      if (!melodic.length) return "Add a melody line using note(…) or n(…).";
      const random = melodic.some((l) => /\?|\||degradeBy|sometimes|often|rarely|choose|rand|irand|shuffle|scramble/.test(l));
      if (!random) return "Add ?, |, .degradeBy() or .sometimes() to your melody line.";
      return true;
    },
  },

  /* ------------------------------------------------------------------ */
  {
    id: "tempo",
    chapter: "7 · Make a track",
    title: "Set the tempo",
    body: `
      <p>Tidal measures speed in [[cpm|cycles per minute]]. Put <code>setcpm(…)</code> on the first line:</p>
      <p><code>setcpm(30)</code> — 30 cycles every minute (the default).</p>
      <p>Thinking in <b>BPM</b> (beats per minute) like a DJ? If each cycle has 4 beats, write <code>setcpm(120/4)</code> for 120 BPM.</p>
      <ul class="try">
        <li>House music: around <code>setcpm(124/4)</code></li>
        <li>Hip-hop: around <code>setcpm(90/4)</code></li>
        <li>Drum &amp; bass: around <code>setcpm(174/4)</code></li>
      </ul>
    `,
    code: `setcpm(120/4)

$: s("bd*4")
$: s("~ cp ~ cp")
$: s("[~ hh]*4")`,
    tidal: `setcps (120/60/4)

d1 $ s "bd*4"
d2 $ s "~ cp ~ cp"
d3 $ s "[~ hh]*4"`,
    tidalNote: "Tidal uses cycles per second (cps) instead of per minute, so divide by 60.",
    goal: `Set the tempo to <b>drum &amp; bass speed</b> — 170 BPM or faster.`,
    hints: [
      `<code>setcpm(174/4)</code>`,
    ],
    check(ctx) {
      const m = ctx.code.match(/setcpm\(\s*([^)]+)\)/);
      if (!m) return "Add setcpm(…) at the top.";
      let v;
      try { v = Function(`"use strict"; return (${m[1]})`)(); } catch { return "I couldn't read the number inside setcpm()."; }
      if (v * 4 >= 170) return true;
      return `That's about ${Math.round(v * 4)} BPM (with 4 beats per cycle). Go faster — 170 or more!`;
    },
  },

  {
    id: "track",
    chapter: "7 · Make a track",
    title: "Your first track",
    body: `
      <p>Here's a small track using everything you've learned: tempo, layers, euclidean rhythms, scales, filters, effects and transformations.</p>
      <p>Play it, then <b>make it yours</b>. Change sounds, notes, scales, numbers. Mute lines with <code>//</code>. Add new layers. There's no wrong answer.</p>
      <p>When you're done, you've learned the core of TidalCycles. 🎉 Head over to <b>Free play</b> to keep going, or take your code to real TidalCycles using the translation at the bottom of the page.</p>
    `,
    code: `setcpm(110/4)

// drums
$: s("bd(3,8)").bank("RolandTR909")
$: s("~ cp").room(0.4)
$: s("hh*8?").gain(0.4).pan(sine)

// bass
$: note("<c2 c2 eb2 g1>*4").s("sawtooth").lpf("<400 800 1600 800>").lpq(8)

// melody
$: n("0 [2 4] <6 7> 4").scale("C:minor").s("triangle")
   .every(4, rev).jux(rev).delay(0.4).room(0.6)`,
    tidal: `setcps (110/60/4)

d1 $ s "bd(3,8)"
d2 $ s "~ cp" # room 0.4
d3 $ s "hh*8?" # gain 0.4 # pan sine
d4 $ note "<c2 c2 eb2 g1>*4" # s "supersaw" # lpf "<400 800 1600 800>" # resonance 0.3
d5 $ jux rev $ every 4 rev $ n (scale "minor" "0 [2 4] <6 7> 4")
   # s "superpiano" # delay 0.4 # delaytime 0.25 # delayfeedback 0.5 # room 0.6`,
    tidalNote: "In Tidal, drum machine banks are separate sample folders, so .bank() has no direct equivalent.",
    goal: `Make the track yours: change it so it has <b>at least 5 layers</b>, and add <b>one new transformation</b> we haven't used in this example (like <code>.fast()</code>, <code>.degradeBy()</code>, <code>.sometimes()</code> or <code>.ply(2)</code>).`,
    hints: [
      `Add a new <code>$:</code> line, or add a transformation to an existing one.`,
      `<code>$: s("arpy*4").n("&lt;0 2 4 7&gt;").ply(2).degradeBy(0.3)</code>`,
    ],
    check(ctx) {
      const layers = (ctx.code.match(/^\s*\$:/gm) || []).length;
      if (layers < 5) return `I see ${layers} layers — make it at least 5.`;
      if (!/\.(fast|slow|degradeBy|sometimes|often|rarely|ply|iter|palindrome|chop|striate|off|superimpose|hurry|swing|shuffle|scramble|linger|euclid)\(/.test(ctx.code))
        return "Add one new transformation, like .ply(2) or .degradeBy(0.3).";
      if (!ctx.events().length) return "Hmm, I can't hear anything. Check for typos.";
      return true;
    },
  },
];

/* Sounds shown in the Sound library. Only names that ship with the default sample pack. */
window.SOUNDS = [
  { group: "Drums", items: ["bd", "sd", "sn", "hh", "ho", "cp", "rs", "lt", "mt", "ht", "cr", "cb", "perc", "tabla", "808bd", "clubkick"] },
  { group: "Instruments", items: ["piano", "arpy", "casio", "bass", "jvbass", "pluck", "sitar", "gtr", "moog", "sax", "pad", "juno"] },
  { group: "Textures", items: ["east", "glitch", "metal", "numbers", "space", "wind", "birds", "jazz", "feel", "future", "speech", "breaks125"] },
  { group: "Synths (use with note)", items: ["sine", "triangle", "square", "sawtooth", "white", "pink"] },
];
