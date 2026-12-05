# Contributing to TidalSteps

Thanks for helping people discover live coding! 🌊

## Ground rules for lessons

TidalSteps is for people who have **never written code**. When you write or edit a lesson:

1. **One new idea per step.** If you need two, make two steps.
2. **Sound first, theory second.** The learner should hear something within seconds.
3. **Plain words.** Avoid jargon. If you must use a term, add it to the glossary and link it with `[[word]]`.
4. **Short.** A lesson should fit on one screen above the editor.
5. **The challenge must be checkable.** It should ask for something the app can verify by listening to the pattern, not just by reading the text.
6. **Starter code must not already pass the challenge.**

## Lesson format

Lessons live in [`js/lessons.js`](js/lessons.js), in the `LESSONS` array, in the order they appear.

```js
{
  id: "my-lesson",                  // unique, never change it once published (progress is saved by id)
  chapter: "2 · Rhythm shapes",     // lessons with the same chapter are grouped together
  title: "Short friendly title",
  body: `
    <p>Explanation in HTML. Link glossary words like [[cycle]] or [[shown text|cycle]].</p>
    <p><code>s("bd sd")</code></p>
    <ul class="try"><li>Things to try</li></ul>
    <div class="tip">A tip box.</div>
  `,
  code: `s("bd sd")`,                  // starter code in the editor
  tidal: `d1 $ s "bd sd"`,           // the same thing in TidalCycles syntax
  tidalNote: "Optional one-liner about the Tidal version.",
  goal: `What the learner should do (HTML).`,
  hints: [`First hint`, `Second hint, usually close to the answer`],
  check(ctx) {
    // return true when solved, or a short, encouraging message saying what's missing
    if (ctx.events().length >= 6) return true;
    return "Add a few more sounds!";
  },
  // optional, for lessons on the Loop Wheel (code must be in the wheel's shape, see js/wheel.js):
  // wheel: true,       shows the wheel above the code
  // codeHidden: true,  folds the code away until the learner opens it
}
```

Progress is saved by `id`, so you can add a lesson anywhere in the list. `npm test` checks that every lesson has all its fields and that wheel lessons draw on the wheel.

### What `check(ctx)` gets

| Helper                   | What it gives you                                                                 |
| ------------------------ | --------------------------------------------------------------------------------- |
| `ctx.code`               | The learner's code with `//` comments removed                                     |
| `ctx.events(from, to)`   | Sounds that **start** between cycle `from` and `to` (default `0, 1`). Each is `{ value, begin, end }`, where `value` has fields like `s`, `n`, `note`, `gain`, `pan`, `cutoff` |
| `ctx.sounds(from, to)`   | A `Set` of the sound names (`s`) in that span                                     |
| `ctx.strings()`          | Every quoted string in the code (the mini-notation)                              |
| `ctx.wheel()`            | The loops as the Loop Wheel reads them (`{ bpm, loops: [{ name, repeat, rings }] }`), or `null` |

Check what the pattern **does** (with `events`) instead of matching exact text, so creative answers also pass.

### Testing your lesson

1. Run `node scripts/serve.mjs` and open the lesson.
2. Press **Check my code** with the starter code. It should say "Not quite yet".
3. Solve it in at least two different ways. Both should pass.
4. Open the 🌊 Tidal panel and make sure the `tidal` field is correct.

## Teaching the code doctor a new mistake

The code doctor ([`js/doctor.js`](js/doctor.js)) is a list of small rules in `RULES`. If you see beginners making a mistake it doesn't catch yet, add a rule:

```js
function myRule(code, ctx) {
  // ctx.error (if the code failed), ctx.sounds, ctx.functions, ctx.pattern
  if (!/something wrong/.test(code)) return;          // nothing to say
  return {
    id: "my-rule",                                     // short unique id
    line: 0,                                           // 0-based line to highlight, or -1
    html: `Plain-words explanation, with <code>examples</code>.`,
    fix: correctedCode,                                // the whole fixed code, or null
  };
}
```

Then add at least one case to [`tests/doctor.test.mjs`](tests/doctor.test.mjs) and run `node tests/doctor.test.mjs`. Rules for broken syntax (quotes, brackets) set `stop: true`, because they cause every other check to go wrong.

## Other ways to help

- **Translations:** the lesson text is all in `js/lessons.js`. Copy it to a new language file and open an issue so we can add a language switch.
- **Tidal translator** (`js/tidal.js`): it supports the functions taught in the course. Adding more functions is a self-contained job.
- **Sounds:** the Sound library list is `window.SOUNDS` at the bottom of `js/lessons.js`.
- **Bugs and ideas:** open an issue and describe what you expected to happen.

By contributing, you agree that your contribution is licensed under the AGPL-3.0-or-later.
