/*
 * SuperDirt output
 * ----------------
 * Sends every sound to SuperDirt (the sound engine TidalCycles uses) instead of
 * playing it in the browser. The browser can't send OSC directly, so it talks
 * to Strudel's official bridge over a WebSocket:
 *
 *   TidalSteps (browser) --WebSocket :8080--> npx @strudel/osc --OSC :57120--> SuperDirt
 *
 * The message format follows @strudel/osc (packages/osc/osc.mjs, AGPL-3.0),
 * plus a few name mappings so the lessons sound right on SuperDirt.
 */
const WS_URL = "ws://localhost:8080";

// Strudel's built-in browser synths don't exist in SuperDirt: use the closest SuperDirt synth.
const SYNTHS = {
  sawtooth: "supersaw", saw: "supersaw", square: "supersquare", sqr: "supersquare",
  triangle: "superpiano", tri: "superpiano", sine: "superpiano", sin: "superpiano",
  piano: "superpiano", white: "supernoise", pink: "supernoise", brown: "supernoise",
};

// In the Mac app, the app sends OSC to SuperDirt itself (desktop/dirt.js): no bridge to start.
const APP = window.tidalstepsApp && window.tidalstepsApp.dirt;
let appOpen = false;

let socket = null;     // open WebSocket, or null
let connecting = null; // Promise while connecting
let collator = null;
const listeners = new Set();
// off | connecting | connected | unconfirmed (app: sending, but SuperDirt didn't say hello) | error
let status = "off";

function setStatus(s) {
  status = s;
  listeners.forEach((fn) => fn(s));
}

const isOpen = () => (APP ? appOpen : !!socket && socket.readyState === WebSocket.OPEN);
function sendMsg(obj) {
  if (APP) APP.send(obj);
  else socket.send(JSON.stringify(obj));
}

function connect() {
  if (APP) {
    if (connecting) return connecting;
    setStatus("connecting");
    connecting = APP.connect()
      .then((r) => { appOpen = true; setStatus(r.confirmed ? "connected" : "unconfirmed"); return r; })
      .catch((e) => { appOpen = false; setStatus("error"); throw e; })
      .finally(() => { connecting = null; });
    return connecting;
  }
  if (socket && socket.readyState === WebSocket.OPEN) return Promise.resolve(socket);
  if (connecting) return connecting;
  setStatus("connecting");
  connecting = new Promise((resolve, reject) => {
    let ws;
    try { ws = new WebSocket(WS_URL); } catch (e) { reject(e); return; }
    const timer = setTimeout(() => { ws.close(); reject(new Error("timeout")); }, 3000);
    ws.addEventListener("open", () => {
      clearTimeout(timer);
      socket = ws;
      setStatus("connected");
      resolve(ws);
    });
    ws.addEventListener("close", () => {
      clearTimeout(timer);
      if (socket === ws) { socket = null; setStatus("error"); }
      reject(new Error("closed"));
    });
    ws.addEventListener("error", () => { clearTimeout(timer); reject(new Error("error")); });
  }).catch((e) => {
    setStatus("error");
    throw e;
  }).finally(() => { connecting = null; });
  return connecting;
}

function disconnect() {
  appOpen = false;
  if (socket) { const s = socket; socket = null; s.close(); }
  setStatus("off");
}

// Turn one Strudel event ("hap") into SuperDirt parameters.
function controlsFromHap(hap, cps) {
  const v = hap.value;
  if (!v || typeof v !== "object") return null;
  const c = Object.assign({}, v, {
    cps,
    cycle: hap.wholeOrPart().begin.valueOf(),
    delta: hap.duration.valueOf() / cps,
  });
  delete c.bank; // drum-machine banks are a browser-only feature; play the plain sample instead

  if (c.n !== undefined) c.n = window.parseNumeral(c.n);
  if (c.note !== undefined) {
    if (window.isNote(c.note)) { c.midinote = window.noteToMidi(c.note, c.octave || 3); delete c.note; }
    else { c.midinote = window.parseNumeral(c.note); delete c.note; }
  }
  if (c.s && SYNTHS[c.s]) c.s = SYNTHS[c.s];
  if (!c.s && c.midinote !== undefined) c.s = "superpiano";

  // Strudel uses filter Q (around 0–50); SuperDirt wants resonance 0–1.
  if (c.resonance !== undefined && c.resonance > 1) c.resonance = Math.min(0.9, c.resonance / 25);
  // Strudel delay has built-in defaults; SuperDirt needs them spelled out.
  if (c.delay !== undefined) {
    if (c.delaytime === undefined) c.delaytime = 0.25;
    if (c.delayfeedback === undefined) c.delayfeedback = 0.5;
  }
  if (c.roomsize !== undefined) c.size = window.parseNumeral(c.roomsize);
  // Loop Wheel writes velocity per hit; SuperDirt's own synths and samples only listen to gain.
  if (c.velocity !== undefined) {
    const vel = window.parseNumeral(c.velocity);
    if (Number.isFinite(vel)) c.gain = (c.gain === undefined ? 1 : window.parseNumeral(c.gain)) * vel;
    delete c.velocity;
  }
  if (c.unit === "c" && c.speed != null) c.speed = c.speed / cps;

  // SuperDirt only understands numbers and strings
  for (const k of Object.keys(c)) {
    const t = typeof c[k];
    if (t !== "number" && t !== "string") delete c[k];
  }
  return c;
}

// Called by Strudel's scheduler for every sound (see Pattern.onTrigger).
async function trigger(hap, currentTime, cps = 1, targetTime) {
  if (!isOpen()) return;
  const controls = controlsFromHap(hap, cps);
  if (!controls) return;
  collator ||= new window.ClockCollator({});
  const timestamp = collator.calculateTimestamp(currentTime, targetTime) * 1000;
  sendMsg({ address: "/dirt/play", args: Object.entries(controls).flat(), timestamp });
}

// Play one sound right now (used by the Sound library preview).
function playNow(value) {
  if (!isOpen()) return false;
  const c = { ...value, cps: 0.5, cycle: 0, delta: 1 };
  if (c.note !== undefined) { c.midinote = window.isNote(c.note) ? window.noteToMidi(c.note, 3) : c.note; delete c.note; }
  if (c.s && SYNTHS[c.s]) c.s = SYNTHS[c.s];
  sendMsg({ address: "/dirt/play", args: Object.entries(c).flat() });
  return true;
}

export const SuperDirt = {
  inApp: !!APP,
  playNow,
  connect,
  disconnect,
  trigger,
  get status() { return status; },
  onStatus(fn) { listeners.add(fn); },
  // Route a pattern to SuperDirt only (true = don't also play it in the browser).
  route: (pattern) => pattern.onTrigger(trigger, true),
};
