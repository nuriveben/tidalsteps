/*
 * Audio out: output devices, master fader, safety limiter and level meter.
 *
 * Strudel sends everything through one gain node into the speakers. We plug in after it:
 *
 *   Strudel ──▶ master fader ──▶ safety limiter ──▶ main output (speakers / interface)
 *                                      └──▶ level meter
 *
 * The cue output (headphones) is picked and tested here; Phase 4 sends the next loop to it.
 * Settings are remembered in this browser / app.
 */
(function () {
  const KEY = "tidalsteps.audio";
  const cfg = Object.assign({ main: "", mainLabel: "", cue: "", cueLabel: "", volumeDb: 0, limiter: true }, read());
  const canPick = typeof AudioContext !== "undefined" && "setSinkId" in AudioContext.prototype;
  const listeners = new Set();

  let ac = null, fader = null, limiter = null, splitter = null, meters = [], patched = null, cueCtx = null;
  let outputs = []; // [{ id, label }]

  function read() { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } }
  function write() { localStorage.setItem(KEY, JSON.stringify(cfg)); }
  const emit = (what) => listeners.forEach((fn) => fn(what));
  const dbToGain = (db) => (db <= -60 ? 0 : Math.pow(10, db / 20));

  // Wire the chain once, and again if Strudel ever rebuilds its output (it does after an offline render).
  function attach() {
    if (!window.getAudioContext || !window.getSuperdoughAudioController) return false;
    ac = window.getAudioContext();
    const out = window.getSuperdoughAudioController().output;
    if (!fader) {
      fader = new GainNode(ac, { gain: dbToGain(cfg.volumeDb) });
      // A safety limiter: hard knee, high ratio, fast attack. Stops sudden overs from hurting ears and speakers.
      limiter = new DynamicsCompressorNode(ac, { threshold: -1, knee: 0, ratio: 20, attack: 0.002, release: 0.08 });
      splitter = new ChannelSplitterNode(ac, { numberOfOutputs: 2 });
      meters = [0, 1].map((i) => {
        const a = new AnalyserNode(ac, { fftSize: 1024 });
        splitter.connect(a, i);
        return { node: a, buf: new Float32Array(1024), peak: -Infinity, hold: -Infinity, holdUntil: 0, clipUntil: 0 };
      });
      route();
    }
    if (out.destinationGain !== patched) {
      try { out.destinationGain.disconnect(); } catch {}
      out.destinationGain.connect(fader);
      patched = out.destinationGain;
    }
    return true;
  }

  // The limiter works on 2 channels; on a multichannel output it's bypassed so outputs 3+ keep working.
  function route() {
    if (!fader) return;
    fader.disconnect();
    limiter.disconnect();
    const multi = ac.destination.channelCount > 2;
    const last = cfg.limiter && !multi ? limiter : fader;
    if (last === limiter) fader.connect(limiter);
    last.connect(ac.destination);
    last.connect(splitter);
    emit("route");
  }

  /* ---------------- devices ---------------- */
  async function listOutputs() {
    if (!navigator.mediaDevices || !navigator.mediaDevices.enumerateDevices) return [];
    const devs = await navigator.mediaDevices.enumerateDevices();
    outputs = devs.filter((d) => d.kind === "audiooutput" && d.deviceId !== "default" && d.deviceId !== "communications")
      .map((d, i) => ({ id: d.deviceId, label: d.label || `Output ${i + 1}` }));
    return outputs;
  }

  // Find a saved device again: by id, or by name if the id changed.
  function findSaved(id, label) {
    if (!id) return "";
    if (outputs.some((o) => o.id === id)) return id;
    const byLabel = outputs.find((o) => o.label === label);
    return byLabel ? byLabel.id : null; // null = the device is not plugged in
  }

  async function setMain(id) {
    if (!canPick) return;
    attach();
    const o = outputs.find((x) => x.id === id);
    cfg.main = id || "";
    cfg.mainLabel = o ? o.label : "";
    write();
    await ac.setSinkId(cfg.main);
    route();
    emit("main");
  }

  function setCue(id) {
    const o = outputs.find((x) => x.id === id);
    cfg.cue = id || "";
    cfg.cueLabel = o ? o.label : "";
    write();
    if (cueCtx && canPick) cueCtx.setSinkId(cfg.cue).catch(() => {});
    emit("cue");
  }

  // A short two-note beep on the cue output, so you can check your headphones.
  async function testCue() {
    if (!cueCtx) cueCtx = new AudioContext(canPick && cfg.cue ? { sinkId: cfg.cue } : {});
    else if (canPick && cueCtx.sinkId !== cfg.cue) await cueCtx.setSinkId(cfg.cue);
    if (cueCtx.state !== "running") await cueCtx.resume();
    const t = cueCtx.currentTime + 0.05;
    [880, 1320].forEach((f, i) => {
      const o = new OscillatorNode(cueCtx, { frequency: f });
      const g = new GainNode(cueCtx, { gain: 0 });
      g.gain.setValueAtTime(0, t + i * 0.18);
      g.gain.linearRampToValueAtTime(0.2, t + i * 0.18 + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + i * 0.18 + 0.16);
      o.connect(g).connect(cueCtx.destination);
      o.start(t + i * 0.18);
      o.stop(t + i * 0.18 + 0.17);
    });
  }

  // Interface unplugged in the middle of a set: fall back to the Mac's default output instead of going silent.
  async function onDeviceChange() {
    await listOutputs();
    if (cfg.main && !outputs.some((o) => o.id === cfg.main) && ac) {
      const lost = cfg.mainLabel || "your output";
      await ac.setSinkId("").catch(() => {});
      route();
      emit({ lost, kind: "main" });
    } else if (cfg.main && ac && ac.sinkId !== cfg.main) {
      // it came back: use it again
      await ac.setSinkId(cfg.main).catch(() => {});
      route();
      emit({ back: cfg.mainLabel, kind: "main" });
    }
    emit("devices");
  }

  async function init() {
    attach();
    await listOutputs();
    if (canPick) {
      const main = findSaved(cfg.main, cfg.mainLabel);
      if (main) { cfg.main = main; await ac.setSinkId(main).catch(() => {}); route(); }
      const cue = findSaved(cfg.cue, cfg.cueLabel);
      if (cue) cfg.cue = cue;
      navigator.mediaDevices.addEventListener("devicechange", () => onDeviceChange());
    }
    emit("ready");
  }

  /* ---------------- fader, limiter, meter ---------------- */
  function setVolumeDb(db) {
    cfg.volumeDb = Math.max(-60, Math.min(6, Number(db)));
    write();
    if (fader) fader.gain.setTargetAtTime(dbToGain(cfg.volumeDb), ac.currentTime, 0.02);
    emit("volume");
  }

  function setLimiter(on) {
    cfg.limiter = !!on;
    write();
    route();
  }

  // Peak level per channel in dB (with a short hold), clip flags and how hard the limiter is working.
  function levels() {
    const now = performance.now();
    const ch = meters.map((m) => {
      m.node.getFloatTimeDomainData(m.buf);
      let p = 0;
      for (let i = 0; i < m.buf.length; i++) { const v = Math.abs(m.buf[i]); if (v > p) p = v; }
      const db = p > 0 ? 20 * Math.log10(p) : -Infinity;
      m.peak = Math.max(db, m.peak - 1.2); // fall back ~70 dB/s at 60 fps
      if (db >= m.hold || now > m.holdUntil) { m.hold = db; m.holdUntil = now + 1200; }
      if (db >= -0.1) m.clipUntil = now + 1500;
      return { db: m.peak, hold: m.hold, clip: now < m.clipUntil };
    });
    const limiting = limiter && cfg.limiter && ac && ac.destination.channelCount <= 2 ? limiter.reduction : 0;
    return { ch, limiting };
  }

  window.AudioOut = {
    init, attach, listOutputs, setMain, setCue, testCue, setVolumeDb, setLimiter, levels,
    canPick,
    get settings() { return { ...cfg }; },
    get outputs() { return outputs.slice(); },
    get multichannel() { return !!ac && ac.destination.channelCount > 2; },
    get currentSink() { return ac ? ac.sinkId : ""; },
    on(fn) { listeners.add(fn); },
  };
})();
