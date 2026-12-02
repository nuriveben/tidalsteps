/*
 * TidalSteps Mac app (Phase 1 shell).
 *
 * The page is the same web app as the website (index.html, css/, js/), served
 * from disk through a private tidalsteps:// address, so it never needs the
 * internet: Strudel lives in vendor/ and the sounds in samples/demo/.
 * The page's own storage (progress, code, uploaded sounds) is kept by Electron
 * in ~/Library/Application Support/TidalSteps.
 *
 * Environment switches (for testing):
 *   TIDALSTEPS_OFFLINE=1   block every request that leaves the app and log it
 *   TIDALSTEPS_SELFTEST=1  load, play a lesson for a few seconds, print RESULT lines, quit
 */
const { app, BrowserWindow, protocol, net, session, shell } = require("electron");
const path = require("node:path");
const { pathToFileURL } = require("node:url");

const ROOT = path.resolve(__dirname, "..");
// Only these parts of the project are served to the page.
const SERVED = ["index.html", "css", "js", "vendor", "samples"];
const SCHEME = "tidalsteps";
const START_URL = `${SCHEME}://app/index.html`;
const OFFLINE = process.env.TIDALSTEPS_OFFLINE === "1";
const SELFTEST = process.env.TIDALSTEPS_SELFTEST === "1";

app.setName("TidalSteps");

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

const served = { files: 0, samples: new Set() };
const blocked = [];

function resolveFile(url) {
  const { pathname } = new URL(url);
  const rel = decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html";
  const file = path.normalize(path.join(ROOT, rel));
  const top = path.relative(ROOT, file).split(path.sep)[0];
  if (!file.startsWith(ROOT + path.sep) || !SERVED.includes(top)) return null;
  return file;
}

function createWindow() {
  const win = new BrowserWindow({
    width: 1360,
    height: 860,
    minWidth: 900,
    minHeight: 600,
    title: "TidalSteps",
    backgroundColor: "#0b1417",
    show: !SELFTEST,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      // Music apps play sound as soon as you press Play; no extra click needed.
      autoplayPolicy: "no-user-gesture-required",
    },
  });

  // Links to websites (docs, install guides) open in the normal browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (e, url) => {
    if (!url.startsWith(`${SCHEME}://app/`)) {
      e.preventDefault();
      if (/^https?:/.test(url)) shell.openExternal(url);
    }
  });

  if (SELFTEST) runSelfTest(win);
  win.loadURL(START_URL);
  return win;
}

/* ---------------- self-test: proves a lesson plays with the network blocked ---------------- */
function runSelfTest(win) {
  const out = (o) => console.log("RESULT " + JSON.stringify(o));
  win.webContents.on("console-message", (e) => {
    const msg = e.message || "";
    if (/error|fail|not found/i.test(msg)) out({ pageConsole: msg.slice(0, 300) });
  });
  win.webContents.once("did-finish-load", async () => {
    try {
      const page = await win.webContents.executeJavaScript(`(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        for (let i = 0; i < 100 && !document.querySelector("#engineStatus.ready"); i++) await wait(100);
        const status = document.querySelector("#engineStatus .label").textContent;
        const sounds = Object.keys((window.soundMap && window.soundMap.get()) || {});
        const want = window.DEMO_PACK.names;
        // Play the first lesson that layers drums, piano and a synth, for 3 seconds.
        document.querySelector('.mode[data-mode="play"]').click();
        const ed = document.getElementById("code");
        ed.value = 'setcpm(120/4)\\n$: s("bd*4, ~ cp, hh*8, ~ oh")\\n$: s("~ arpy ~ arpy:2")\\n$: note("c3 e3 g3 c4").s("piano")\\n$: note("c2 g2").s("bass")\\n$: s("tom rim sd sh").fast(2)\\n$: note("c5 e5").s("triangle")';
        ed.dispatchEvent(new Event("input"));
        document.getElementById("playBtn").click();
        await wait(3000);
        const message = (document.getElementById("message") || {}).textContent || "";
        const ac = window.getAudioContext && window.getAudioContext();
        const result = { status, missingSounds: want.filter((n) => !sounds.includes(n)), audio: ac && ac.state, message: message.trim().slice(0, 200), app: !!window.tidalstepsApp };
        document.getElementById("playBtn").click();
        return result;
      })()`);
      out({ page });
    } catch (err) {
      out({ error: String(err) });
    }
    out({ servedFiles: served.files, demoSamplesLoaded: [...served.samples].sort(), blockedRequests: blocked });
    app.quit();
  });
}

app.whenReady().then(() => {
  protocol.handle(SCHEME, (req) => {
    const file = resolveFile(req.url);
    if (!file) return new Response("Not found", { status: 404 });
    served.files++;
    const m = /samples\/demo\/(.+\.wav)$/.exec(file.split(path.sep).join("/"));
    if (m) served.samples.add(m[1]);
    return net.fetch(pathToFileURL(file).toString());
  });

  if (OFFLINE) {
    session.defaultSession.webRequest.onBeforeRequest((details, cb) => {
      const ok = /^(tidalsteps|devtools|data|blob|file|chrome-extension):/.test(details.url);
      if (!ok) blocked.push(details.url);
      cb({ cancel: !ok });
    });
  }

  createWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});

app.on("window-all-closed", () => app.quit());
