# TidalSteps 🌊

**Learn to make music with code, one small step at a time.**

TidalSteps is a free, open-source, in-browser course for [TidalCycles](https://tidalcycles.org) and algorithmic music. You don't need any coding experience, and you don't need to install anything. Open the page, press Play, and start making music.

**▶ Try it: [nuriveben.github.io/tidalsteps](https://nuriveben.github.io/tidalsteps/)**

![The Loop Wheel in TidalSteps: four coloured rings (kick, snare, arpy, hi-hat) cut into slices, two loops in a chain below, and the code the wheel writes underneath](docs/screenshot-wheel.png)

- **25 short steps** in 8 chapters, from your first drum hit to a full track. The first chapter starts on the Loop Wheel with no typing, then opens the code it wrote
- **Learn by doing.** Every step has a small challenge that the app checks for you, with hints if you get stuck
- **See what you hear.** A live picture shows every sound in the cycle as it plays
- **Plain-language explanations.** Words like *cycle* or *pattern* show a short explanation when you hover over them
- **Friendly error messages.** "There's no sound called 'bdx'" instead of a stack trace
- **Code doctor.** When code doesn't work, TidalSteps marks the problem line, explains the likely mistake and offers a one-click **🔧 Fix it** (undo with Ctrl/⌘+Z). It catches missing quotes and brackets, typos in function and sound names (`fsat` → `fast`, `sdd` → `sd`), missing dots and commas, decimal commas (`0,5` → `0.5`), curly quotes, notes written with `s()`, patterns that need `$:`, and even TidalCycles code pasted in (`d1 $ s "bd" # room 0.3` → `$: s("bd").room(0.3)`). The **🩺 Help me fix it** button checks your code any time. It's rule-based and works offline
- **Built for real Tidal.** Each step shows the same code in TidalCycles (Haskell) syntax, and your own code is translated automatically, so you can take it to Tidal + SuperCollider when you're ready
- **Loop Wheel:** each ring is an instrument, each slice a step, each wheel a loop, and loops play in a chain. Hold a slice for its volume and sample, press ∴ to spread hits evenly, drag loops to reorder them. A line the wheel can't draw shows as a locked ring that still plays. Every loop is code: the wheel reads and writes `const A = stack(s("…"), …)` and `$: arrange([4, A], [2, B])` in the editor, and the code is what plays
- **Free play mode** with a sound library, auto-save, share links and download
- **Works offline.** A small set of free demo sounds comes built in (drums, piano, arpy, bass, toms); everything else is your own sounds
- **Your own sounds.** Upload WAV/MP3/OGG/FLAC/M4A files, or drop them on the Sound library, give them a name, and use them like any built-in sound: `s("mykick:0 mykick:1")`. Files stay in your browser and are never uploaded to a server

## How it works

TidalSteps runs on [Strudel](https://strudel.cc), the official JavaScript port of TidalCycles made by the Tidal community. Strudel uses the same pattern engine and the same mini-notation (`"bd [sd sd] <hh cp>"`), but it runs in the browser. That means beginners can start in seconds without installing Haskell, SuperCollider and SuperDirt.

| You write (Strudel)                        | Tidal equivalent                              |
| ------------------------------------------ | --------------------------------------------- |
| `s("bd sd")`                               | `d1 $ s "bd sd"`                              |
| `$: s("bd*4")` (several lines)             | `d1`, `d2`, `d3` …                            |
| `.room(0.5)`                               | `# room 0.5`                                  |
| `.fast(2)`                                 | `fast 2 $ …`                                  |
| `.every(4, rev)`                           | `every 4 rev $ …`                             |
| `setcpm(120/4)`                            | `setcps (120/60/4)`                           |

## Play through real SuperDirt (optional)

By default the sound plays in the browser. Switch **Sound → SuperDirt** in the top bar to send every note to [SuperDirt](https://github.com/musikinformatik/SuperDirt), the sound engine TidalCycles uses, so you can use your own SuperCollider setup, samples and audio interface:

```
TidalSteps (browser) ──WebSocket :8080──▶ npx @strudel/osc ──OSC :57120──▶ SuperDirt
```

1. Install SuperCollider and SuperDirt ([TidalCycles install guide](https://tidalcycles.org/docs/getting-started/)). You don't need Haskell for this mode.
2. In SuperCollider, run `SuperDirt.start;`
3. In a terminal, run `npx @strudel/osc` (Strudel's official bridge) and leave it open.
4. In TidalSteps, choose **Sound → SuperDirt** and press Play.

Browser synths are swapped for the closest SuperDirt synths (`sawtooth` → `supersaw`, `square` → `supersquare`, `triangle`/`sine`/`piano` → `superpiano`). `.bank()` drum machines are browser-only, so SuperDirt plays the plain sample instead. Sounds you upload live in the browser only: to use them with SuperDirt, put the files in a folder with the same name and load it in SuperCollider with `~dirt.loadSoundFiles("/path/to/folder");`. Use Chrome, Edge or Firefox; Safari may block a website from connecting to `localhost`.

## Run it

It's plain HTML, CSS and JavaScript (ES modules). [Vite](https://vite.dev) runs it while you work and builds it for hosting and for the Mac app:

```bash
npm install
npm run dev      # http://localhost:5173, reloads as you edit
npm run build    # dist/: the finished site, also what the Mac app loads
npm test         # code doctor, Loop Wheel and lesson tests
```

You can also skip npm: browsers run the modules as they are, so `node scripts/serve.mjs` (or any static file server) and http://localhost:5173 work too.

No internet connection is needed. Strudel is stored in `vendor/`, and the sounds come from the small demo pack in `samples/demo/` plus the sounds you upload.

### Mac app (build it yourself for now)

The same app also runs as a Mac app that works fully offline. There's no download yet: a signed build will appear under [Releases](https://github.com/nuriveben/tidalsteps/releases) when it's ready. Until then you can run or build it from this folder (steps below), on a Mac with Apple silicon. In the app, Free play works with **projects**: folders in `~/Documents/TidalSteps`.

```
~/Documents/TidalSteps/My first project/
  main.strudel        your code, saved as you type (plain text: open it in any editor)
  history/            a copy every time you press Play with changed code (last 300 kept)
  sounds/kick/        your samples: s("kick:0"), s("kick:1") …
```

Drop audio files or a whole folder on the Sound library to add sounds to the project: each sub-folder becomes one sound, like Tidal's Dirt-Samples. Before anything is copied you can rename each sound (that's the name you type in your code), and later rename it with ✎; TidalSteps can change the name in your code too. Lesson progress and settings stay in the app's own storage (`~/Library/Application Support/TidalSteps`).

- **Audio:** the top bar has a left/right level meter, a master fader (double-click for 0 dB) and ⚙ audio settings. There you choose the main output (what the audience hears) and the cue output (your headphones; ▶ Test checks it), and turn the safety limiter on or off. If the interface is unplugged during a set, sound moves to the Mac's default output, and goes back when it's plugged in again. These work on the website too, in Chrome and Edge.
- **SuperDirt without a bridge:** in the app, **Sound → SuperDirt** sends OSC straight to SuperDirt on port 57120. Just run `SuperDirt.start;` in SuperCollider; you don't need `npx @strudel/osc`.
- **Coming from the website:** on the website, click **💾 Back up** under the lesson list. It saves one file with your finished steps, your code and your own sounds. In the app, choose that file (the app offers this on first launch, and **📂 Restore** is always under the lesson list). Your Free play code and sounds become a project called "From the browser". The same file also moves everything between two browsers or two Macs.

```bash
npm install                            # once, in the project folder (for Vite)
cd desktop && npm install && npm start # builds the page into dist/, then opens the app
```

**Build the app** (Apple silicon), in `desktop/`:

```bash
npm run dist:test   # release/TidalSteps-<version>-arm64.dmg, signed only for this Mac (ad-hoc)
npm run dist        # signed with your Developer ID and notarized by Apple: opens on any Mac
```

`npm run selftest:dist` runs the self-test on the built app. `npm run dist` needs, once per Mac:

1. A **Developer ID Application** certificate in your keychain. In Xcode, open *Settings → Accounts*, pick your team, then *Manage Certificates → + → Developer ID Application*.
2. A saved notarization login. Make an app-specific password at [account.apple.com](https://account.apple.com) (*Sign-In and Security*), then run the command below and paste the password when it asks:
   `xcrun notarytool store-credentials TidalSteps --apple-id <your Apple ID> --team-id <your Team ID>`
3. Then build with `APPLE_KEYCHAIN_PROFILE=TidalSteps npm run dist`.

`npm run selftest` builds the page and starts the app in a throwaway folder with every internet request blocked. It plays every demo sound, imports and renames project sounds, checks autosave and History, sends a pattern to a fake SuperDirt, measures the fader and limiter, switches outputs, restores a backup and moves old sounds into a project, and prints the result.

### Publish it for free

Because it's a static site, you can host it anywhere for free:

- **GitHub Pages:** this repo already does it. [`.github/workflows/website.yml`](.github/workflows/website.yml) runs the tests, builds `dist/` and publishes it every time `main` changes. In a fork, turn it on once in *Settings → Pages → Source: GitHub Actions*. Pull requests run the tests too ([`tests.yml`](.github/workflows/tests.yml))
- **Netlify / Cloudflare Pages / Codeberg Pages:** drag and drop the folder, or connect the repo

The folder works as it is. For a smaller, faster site, run `npm run build` and publish `dist/` instead.

## Project layout

```
index.html        page structure
css/style.css     all styling
js/lessons.js     the course: lessons, glossary, sound library  ← edit this to add lessons
js/tidal.js       Strudel → TidalCycles translator
js/superdirt.js   optional output to SuperDirt via the @strudel/osc bridge (or the app's own)
js/audio.js       output devices, master fader, safety limiter, level meter
js/mysounds.js    learners' own samples, saved in the browser (IndexedDB)
js/backup.js      💾 Back up / 📂 Restore: progress, code and sounds in one file
js/doctor.js      code doctor: finds common mistakes and suggests fixes
js/wheel.js       Loop Wheel: reads and writes loop code as rings and slices
tests/            run with: npm test (code doctor, Loop Wheel, lessons)
docs/             roadmap (roadmap.html), Phase 0 results (phase0.md), README screenshot
.github/          website deploy and test workflows, issue and pull request templates
spikes/           Phase 0 experiments (offline render, Electron audio tests)
js/demopack.js    names of the bundled demo sounds
js/app.js         editor, audio engine, visualiser, progress, checks (the entry module)
samples/demo/     the demo pack: public-domain and CC0 sounds, with their licences
vendor/           Strudel 1.3.0, stored locally so nothing loads from the internet
desktop/          the Mac app (Electron)
scripts/serve.mjs tiny local web server (if you don't want npm)
vite.config.js    the build: bundles js/ and css/, copies vendor/ and samples/ into dist/
```

## Known limits

TidalSteps is young. Things that don't work yet, so you're not surprised:

- **Tidal translation of Loop Wheel code.** The 🌊 Tidal panel can't translate `const A = stack(…)` and `arrange(…)` yet. Each wheel lesson shows a hand-written Tidal version instead.
- **No Mac download yet.** See [Mac app](#mac-app-build-it-yourself-for-now) above; Apple silicon only for now.
- **SuperDirt and the wheel's volume per hit.** `.velocity(…)` is sent to SuperDirt as `gain`. This hasn't been tested with a real SuperDirt setup yet.
- **Safari and SuperDirt.** Safari may block a website from talking to SuperDirt on `localhost`; use Chrome, Edge or Firefox for that mode.
- **Your progress lives in one browser.** Use **💾 Back up** to move it to another browser or computer.

The roadmap ([`docs/roadmap.html`](docs/roadmap.html): download it and open it in a browser) lists what's coming next: export to WAV and MP3, a gig mode with cueing on headphones, and MIDI knobs.

## Contributing

Lessons are plain data in [`js/lessons.js`](js/lessons.js), so you can add or improve a lesson without knowing how the rest of the app works. See [CONTRIBUTING.md](CONTRIBUTING.md). Translations, new lessons, better explanations and bug reports are all welcome: use the [issue forms](https://github.com/nuriveben/tidalsteps/issues/new/choose).

Everyone taking part is asked to follow the [code of conduct](CODE_OF_CONDUCT.md). Found a security problem? Please report it privately, as described in [SECURITY.md](SECURITY.md).

## Credits and license

- [TidalCycles](https://tidalcycles.org) by Alex McLean and contributors
- [Strudel](https://strudel.cc) by Felix Roos, Alex McLean and contributors (AGPL-3.0)
- Demo sounds: [uzu-drumkit](https://github.com/tidalcycles/uzu-drumkit) by Switch Angel (public domain) and the [Versilian Community Sample Library](https://github.com/sgossner/VCSL) (CC0). See [samples/demo/README.md](samples/demo/README.md)

TidalSteps is released under the **GNU Affero General Public License v3.0 or later** (see [LICENSE](LICENSE)), the same license as Strudel. You can use, change and share it freely. If you publish a changed version, including as a website, you must share your source code under the same license.

**Music you make with TidalSteps is yours.** The license covers the app's code, not the music you create with it.
