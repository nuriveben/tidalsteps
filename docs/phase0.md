# Phase 0 results: spikes and Loop Wheel prototype

Date: 2 Dec 2026. Machine: MacBook Pro (Apple silicon), Electron 45.6.0, Strudel @strudel/web 1.3.0.
Raw numbers: [`spikes/results-electron.jsonl`](../spikes/results-electron.jsonl).

| # | Question | Verdict |
|---|---|---|
| 1 | Can we render WAV faster than real time? | **GO** |
| 2 | Can Electron pick the output device on macOS? | **GO** |
| 2b | Multichannel audio interfaces (outputs 3–4 …) | **GO**: Audient EVO16 opened with all 24 outputs (ear check of outputs 3–4 still to do) |
| 3 | Does timing hold while the screen is busy? | **GO, with the audio engine in its own process** (required) |
| 4 | Live to speakers + cue to headphones at the same time | **GO**, with periodic re-sync |
| 5 | Loop Wheel prototype | **Done**: in the web app as the "Loop Wheel" mode |
| 6 | Royalty-free demo pack | **Chosen** (see below); files get pulled in Phase 1 |

## 1. Offline rendering: GO

Strudel already has `renderPatternAudio(pattern, cps, begin, end, sampleRate, …)`, built on `OfflineAudioContext`.
Spike: [`spikes/render.html`](../spikes/render.html).

- 16 cycles (32 s of audio, drums + synth + reverb + delay) rendered in **2.8 s → 11.5× faster than real time**, including sample loading.
- Output: 48 kHz stereo WAV, not silent (RMS 0.16).

Two catches that shape the design:
- It **closes the live AudioContext**, so rendering during playback would stop the music.
- A second render in the same page did not finish.

**So:** every export runs in its own hidden window and process, which is thrown away afterwards. It also writes 16-bit only by default; the WAV writer has a 32-bit float path, and 24-bit we add ourselves.

## 2. Output device selection: GO

Spike: [`spikes/electron/`](../spikes/electron/), run with `npx electron .` in that folder.

- `AudioContext({ sinkId })` works in Electron 45, and `setSinkId` exists.
- All 3 outputs on this Mac were listed by name and opened: headphones (48 kHz, 5.3 ms base latency, 13 ms output latency) and MacBook speakers (44.1 kHz, 5.8 / 28 ms).
- **Multichannel: GO.** With an Audient EVO16 plugged in, Electron listed it by name, reported `maxChannels: 24`, and opened an AudioContext with all 24 output channels (44.1 kHz). The timing results were the same as without it.
- Still to check: that sound sent to channels 3–4 actually comes out of outputs 3–4 (an ear test). The EVO16 also reports `outputLatency: 0`, which is not real. The app must not trust that number for latency compensation; it needs a user-set offset.

## 3. Timing under a busy screen: GO only with a separate audio process

The test played 16th notes at 180 BPM for 10 s (120 events) while the page was blocked for X ms every 300 ms.

| UI blocked | Events played | Dropped |
|---|---|---|
| none | 122 / 120 | 0 |
| 40 ms | 122 / 120 | 0 |
| 120 ms | 103 / 120 | **14 %** |
| 250 ms | 84 / 120 | **30 %** |

Strudel never plays a note late; it **drops** the notes it can't make in time ("skip query: too late"). Short UI hiccups are fine. Longer ones happen at gigs (a big code change, the projector window, a heavy visual), and when they do, notes vanish.

**So:** the plan's separate audio process is required, not optional. The editor window can freeze, but the audio process must keep scheduling. That is Phase 4, and it should come early in it.

## 4. Two outputs at once (cue): GO

The test ran two AudioContexts at the same time: live on the headphone output, cue on the MacBook speakers. The two are different hardware with different clocks (48 kHz vs 44.1 kHz).

| Live | Cue | Drift after 20 s |
|---|---|---|
| Headphones | MacBook speakers (run 1) | 0.5 ms |
| Headphones | MacBook speakers (run 2) | 5.9 ms |
| Headphones | Audient EVO16 | 0.5 ms |

Jitter from reading the clocks is up to 6 ms in every run.

- The worst case, 5.9 ms per 20 s, would be about 1 s per hour if left alone. **So:** the cue engine re-aligns to the live clock every cycle, instead of running freely. Even at the worst rate, that is under 1 ms of drift within one 2-second cycle, which you can't hear.
- With one interface (outputs 1–2 live, 3–4 cue) there is only one clock, so there should be no drift at all. The EVO16 opens with 24 outputs (see 2b), but this exact setup still needs its own test.

## 5. Loop Wheel prototype: done

In the web app: the **Loop Wheel** button in the top bar. Code: [`js/wheel.js`](../js/wheel.js). Tests: `node tests/wheel.test.mjs` (20 cases).

- Every loop is code: `const A = stack(s("…"), …)` and `$: arrange([4, A], [2, B])`. The wheel reads that code and draws it.
- Tapping the wheel rewrites the code, and Ctrl/⌘+Z undoes it.
- If you type something the wheel can't draw (effects, groups, two sounds in one ring), the wheel greys out and says so. The code still plays.
- Rings: 1–16 slices, sound picker (including your own sounds), mute, remove. Loops: repeat count, add (copies the current one), remove. Tempo in BPM.
- A playhead goes round once per cycle, the slice being played lights up, and the loop that is sounding gets a green dot.
- Checked in the browser:
  - plays through Strudel
  - editing while playing works
  - lock and undo
  - adding a loop
  - no sideways scrolling at phone width
- Your try-out (2 Dec 2026): looks good for now. A test with a real beginner is still to come.

## 6. Demo pack: chosen

Dirt-Samples, dough-samples and tidal-drum-machines all have **no licence**, so none of them can be shipped. Picks:

| Names | Source | Licence |
|---|---|---|
| bd, sd, hh, oh, cp, rim | [tidalcycles/uzu-drumkit](https://github.com/tidalcycles/uzu-drumkit), only the `*_switchangel*` files | Unlicense (public domain) |
| arpy, bass, piano, tom | [VCSL](https://github.com/sgossner/VCSL): Clavisynth C4 / C2, Yamaha Upright C4 (trimmed), Tom 1/2 | CC0 |

Pack size is about 2–4 MB. The licence texts go in the pack's `LICENSES/` folder.

**Knock-on work for Phase 1:** the lessons use many Dirt-Samples names (`casio`, `jvbass`, `tabla`, `ho` and others). The lessons have to be rewritten to use the demo-pack names, or those steps play nothing in the app. The new `arpy` also won't sound like the old one.

## What changes in the plan

- Phase 3 (Export): renders run in a separate hidden window, one per export.
- Phase 4 (Gig mode): the separate audio process goes first, because everything else depends on it. The cue engine syncs to the live clock every cycle.
- Phase 1: rewrite the lessons for the demo-pack sound names.
- Multichannel interfaces work (EVO16, 24 outputs). Still open: an ear test of outputs 3–4, and live + cue on one interface. Both can wait for the Phase 4 cue engine.
- Latency compensation uses a user-set offset, because interfaces may report `outputLatency: 0`.
