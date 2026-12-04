/*
 * TidalSteps Mac app (Phase 1 shell).
 *
 * The page is the same web app as the website, built by Vite into dist/ (`npm run build`
 * in the project folder; `npm start` here does that first), served from disk through a private tidalsteps:// address, so it never needs the
 * internet: Strudel lives in vendor/ and the sounds in samples/demo/.
 * The page's own storage (progress, code, uploaded sounds) is kept by Electron
 * in ~/Library/Application Support/TidalSteps.
 *
 * Environment switches (for testing):
 *   TIDALSTEPS_OFFLINE=1   block every request that leaves the app and log it
 *   TIDALSTEPS_SELFTEST=1  load, play a lesson for a few seconds, print RESULT lines, quit
 */
const { app, BrowserWindow, protocol, net, session, shell, ipcMain, dialog } = require("electron");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { makeProjects } = require("./projects");
const { makeDirt } = require("./dirt");

const ROOT = path.resolve(__dirname, "..");
// The page comes from the Vite build. Only these parts of it are served.
// In a packaged app the build is copied next to this file as web/ (see "build" in package.json).
const WEB = app.isPackaged ? path.join(__dirname, "web") : path.join(ROOT, "dist");
const SERVED = ["index.html", "assets", "vendor", "samples"];
const SCHEME = "tidalsteps";
const START_URL = `${SCHEME}://app/index.html`;
const OFFLINE = process.env.TIDALSTEPS_OFFLINE === "1";
const SELFTEST = process.env.TIDALSTEPS_SELFTEST === "1";

app.setName("TidalSteps");

// The self-test never touches your real projects or settings.
if (SELFTEST) {
  process.env.TIDALSTEPS_DIRT_PORT ||= "57199"; // a fake SuperDirt, never the real one on 57120
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tidalsteps-selftest-"));
  app.setPath("documents", path.join(tmp, "Documents"));
  app.setPath("userData", path.join(tmp, "userData"));
}
const projects = makeProjects(app);
// The self-test talks to a fake SuperDirt on another port, so it never plays through a real one.
const dirt = makeDirt({ port: Number(process.env.TIDALSTEPS_DIRT_PORT) || 57120 });

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

const served = { files: 0, samples: new Set() };
let selftestPick = null;
const blocked = [];

function resolveFile(url) {
  const { pathname } = new URL(url);
  const rel = decodeURIComponent(pathname).replace(/^\/+/, "") || "index.html";
  const file = path.normalize(path.join(WEB, rel));
  const top = path.relative(WEB, file).split(path.sep)[0];
  if (!file.startsWith(WEB + path.sep) || !SERVED.includes(top)) return null;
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

      // Projects: a sound folder with two sub-folders, autosave, history on Play.
      const kit = path.join(app.getPath("documents"), "..", "mykit");
      for (const [sound, src] of [["kick", "bd"], ["snare", "sd"]]) {
        fs.mkdirSync(path.join(kit, sound), { recursive: true });
        for (const f of ["0.wav", "1.wav"]) fs.copyFileSync(path.join(WEB, "samples/demo", src, f), path.join(kit, sound, `My ${sound} ${f}`));
      }
      selftestPick = [kit]; // the "Add sounds" picker returns this folder instead of opening Finder
      const proj = await win.webContents.executeJavaScript(`(async () => {
        const wait = (ms) => new Promise((r) => setTimeout(r, ms));
        const P = window.tidalstepsApp.projects;
        const $ = (id) => document.getElementById(id);
        const first = $("projectSelect").value;
        const libNames = () => [...document.querySelectorAll("#projectSoundList .sound > button:first-child")].map((b) => b.textContent);

        // 1. Add the folder: the name dialog suggests kick + snare; rename kick to "Big Kick!" before adding.
        $("uploadBtn").click();
        await wait(600);
        const suggested = [...document.querySelectorAll("#soundNameRows input")].map((i) => i.value);
        const kickInput = document.querySelector("#soundNameRows input");
        kickInput.value = "Big Kick!";
        kickInput.dispatchEvent(new Event("input"));
        const cleanedNote = document.querySelector("#soundNameRows .name-note").textContent;
        const useHint = document.querySelector("#soundNameRows .use").textContent;
        $("soundNameOkBtn").click();
        await wait(900);
        const afterAdd = libNames();

        // 2. Code using the sounds, then rename "snare" to "clap2" with "also change it in my code".
        const ed = $("code");
        ed.value = 'setcpm(120/4)\\n$: s("big_kick snare:1 big_kick snare")';
        ed.dispatchEvent(new Event("input"));
        $("playBtn").click();
        await wait(1500);
        const msg1 = $("message").textContent.trim();
        const snareChip = [...document.querySelectorAll("#projectSoundList .sound")].find((w) => w.firstChild.textContent === "snare");
        [...snareChip.querySelectorAll("button")].find((b) => b.textContent === "✎").click();
        await wait(300);
        const renameInput = document.querySelector("#soundNameRows input");
        renameInput.value = "clap2";
        renameInput.dispatchEvent(new Event("input"));
        $("soundNameOkBtn").click();
        await wait(900);
        const codeAfterRename = ed.value;
        const afterRename = libNames();
        $("playBtn").click();
        await wait(1500);
        const msg2 = $("message").textContent.trim();

        ed.value = 'setcpm(130/4)\\n$: s("big_kick:1*4, ~ clap2")';
        ed.dispatchEvent(new Event("input"));
        $("playBtn").click();
        await wait(1500);
        $("stopBtn").click();
        await wait(500);
        const history = await P.history(first);
        return { project: first, suggested, cleanedNote, useHint, afterAdd, afterRename, codeAfterRename, historyCount: history.length, newestHistoryLine: history[0] && history[0].preview, messages: [msg1, msg2].map((m) => m.slice(0, 160)), saved: $("projectSaved").textContent };
      })()`);
      // read it now: the SuperDirt and audio tests below play other code in the same project
      const onDisk = fs.readFileSync(path.join(projects.ROOT, proj.project, "main.strudel"), "utf8");
      out({ superdirt: await testSuperDirt(win), audio: await testAudioOut(win) });
      out({ backup: await testBackup(win) });

      if (process.env.TIDALSTEPS_SHOT) {
        // the "name your sounds" dialog, with one name that needs cleaning and one clash with a built-in sound
        await win.webContents.executeJavaScript(`(async () => {
          document.getElementById("uploadBtn").click();
          await new Promise((r) => setTimeout(r, 600));
          const [a, b] = document.querySelectorAll("#soundNameRows input");
          a.value = "My Kick"; b.value = "sd";
          a.dispatchEvent(new Event("input"));
          document.querySelector("#soundNameRows details").open = true;
        })()`);
        await new Promise((r) => setTimeout(r, 400));
        fs.writeFileSync(process.env.TIDALSTEPS_SHOT, (await win.webContents.capturePage()).toPNG());
        await win.webContents.executeJavaScript(`document.getElementById("soundNameDialog").close()`);
        // the audio dialog, while something plays, so the meter moves
        await win.webContents.executeJavaScript(`(async () => {
          document.getElementById("playBtn").click();
          await new Promise((r) => setTimeout(r, 800));
          document.getElementById("audioBtn").click();
          await new Promise((r) => setTimeout(r, 800));
        })()`);
        fs.writeFileSync(process.env.TIDALSTEPS_SHOT.replace(/\.png$/, "-audio.png"), (await win.webContents.capturePage()).toPNG());
        await win.webContents.executeJavaScript(`document.getElementById("audioDialog").close(); document.getElementById("stopBtn").click();`);
        await new Promise((r) => setTimeout(r, 600));
        fs.writeFileSync(process.env.TIDALSTEPS_SHOT.replace(/\.png$/, "-2.png"), (await win.webContents.capturePage()).toPNG());
      }
      out({ projects: proj, mainStrudelMatches: onDisk === 'setcpm(130/4)\n$: s("big_kick:1*4, ~ clap2")', soundFolders:fs.readdirSync(path.join(projects.ROOT, proj.project, "sounds")) });
    } catch (err) {
      out({ error: String(err) });
    }
    out({ servedFiles: served.files, demoSamplesLoaded: [...served.samples].sort(), blockedRequests: blocked });
    app.quit();
  });
}

/* ---------------- projects: the page asks, the main process reads and writes files ---------------- */
function registerProjectIpc() {
  const h = (name, fn) => ipcMain.handle("projects:" + name, (_e, ...args) => fn(...args));
  h("root", () => projects.ROOT);
  h("list", () => projects.list());
  h("create", (name, code) => projects.create(name, code));
  h("open", (name) => projects.open(name));
  h("save", (name, code) => projects.save(name, code));
  h("snapshot", (name, code) => projects.snapshot(name, code));
  h("history", (name) => projects.history(name));
  h("readHistory", (name, id) => projects.readHistory(name, id));
  h("importSounds", (name, paths) => projects.importSounds(name, paths));
  h("scanSounds", (paths) => projects.scanSounds(paths));
  h("importGroups", (name, groups) => projects.importGroups(name, groups));
  h("importData", (name, groups) => projects.importData(name, groups));
  h("renameSound", (name, from, to) => projects.renameSound(name, from, to));
  h("removeSound", (name, sound) => projects.removeSound(name, sound));
  // Opens the Finder picker and returns what was picked; nothing is copied yet.
  h("pickPaths", async () => {
    if (SELFTEST && selftestPick) return selftestPick;
    const r = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), {
      title: "Add sounds to this project",
      buttonLabel: "Add",
      message: "Pick audio files, or a folder. Each sub-folder becomes one sound.",
      properties: ["openFile", "openDirectory", "multiSelections"],
      filters: [{ name: "Audio", extensions: ["wav", "mp3", "ogg", "flac", "m4a", "aac", "aif", "aiff"] }],
    });
    return r.canceled || !r.filePaths.length ? null : r.filePaths;
  });
  h("reveal", (name) => shell.openPath(projects.dirOf(name)));
}

/* ---------------- SuperDirt: OSC straight from the app, no `npx @strudel/osc` needed ---------------- */
function registerDirtIpc() {
  ipcMain.handle("dirt:connect", () => dirt.connect());
  // fire-and-forget: one message per note, so no reply
  ipcMain.on("dirt:send", (_e, data) => dirt.send(data));
}

/* ---------------- self-test helpers ---------------- */
// Read one OSC packet (a message or a one-message bundle).
function decodeOsc(buf) {
  const str = (o) => { const e = buf.indexOf(0, o); return [buf.toString("utf8", o, e), o + Math.ceil((e - o + 1) / 4) * 4]; };
  let o = 0, time = null;
  if (buf.toString("utf8", 0, 7) === "#bundle") {
    const secs = buf.readUInt32BE(8) + buf.readUInt32BE(12) / 2 ** 32;
    time = (secs - 2208988800) * 1000;
    o = 20;
    buf = buf.subarray(o, o + buf.readInt32BE(16));
    o = 0;
  }
  let address, types;
  [address, o] = str(o);
  [types, o] = str(o);
  const args = [];
  for (const t of types.slice(1)) {
    if (t === "i") { args.push(buf.readInt32BE(o)); o += 4; }
    else if (t === "f") { args.push(+buf.readFloatBE(o).toFixed(4)); o += 4; }
    else if (t === "s") { let s; [s, o] = str(o); args.push(s); }
  }
  return { address, types, args, time };
}

// A fake SuperDirt on the test port: answers the hello and records what arrives.
async function testSuperDirt(win) {
  const dgram = require("node:dgram");
  const server = dgram.createSocket("udp4");
  const got = [];
  server.on("message", (buf, rinfo) => {
    const m = decodeOsc(buf);
    got.push({ ...m, at: Date.now() });
    if (m.address === "/dirt/handshake") server.send(Buffer.from("/dirt/handshake/reply\0\0\0,\0\0\0"), rinfo.port, rinfo.address);
  });
  await new Promise((r) => server.bind(Number(process.env.TIDALSTEPS_DIRT_PORT), "127.0.0.1", r));
  const page = await win.webContents.executeJavaScript(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    document.querySelector('[data-out="superdirt"]').click();
    await wait(1200);
    const status = window.SuperDirt.status;
    const ed = document.getElementById("code");
    ed.value = 'setcpm(120/4)\\n$: s("bd*4, ~ cp").room(0.2)\\n$: note("c3 e3").s("sawtooth")';
    ed.dispatchEvent(new Event("input"));
    document.getElementById("playBtn").click();
    await wait(2100);
    document.getElementById("stopBtn").click();
    const help = [...document.querySelectorAll("#dirtHelp .steps > li")].filter((li) => !li.classList.contains("hidden")).length;
    document.querySelector('[data-out="browser"]').click();
    await wait(200);
    return { status, visibleHelpSteps: help, message: document.getElementById("message").textContent.trim().slice(0, 120) };
  })()`);
  server.close();
  const plays = got.filter((m) => m.address === "/dirt/play");
  const sample = plays.find((m) => m.args.includes("bd"));
  const synth = plays.find((m) => m.args.includes("supersaw"));
  const lead = plays.filter((m) => m.time).map((m) => m.time - m.at);
  return {
    page,
    handshake: got.some((m) => m.address === "/dirt/handshake"),
    plays: plays.length,
    bdMessage: sample && { types: sample.types, args: sample.args },
    sawtoothBecomes: synth ? "supersaw" : null,
    timedBundles: lead.length,
    msAheadMinMax: lead.length ? [Math.round(Math.min(...lead)), Math.round(Math.max(...lead))] : null,
  };
}

// Bringing things over from the website: a backup file made the way the website makes one, and
// sounds left in the app's own browser storage by an earlier version.
async function testBackup(win) {
  const result = await win.webContents.executeJavaScript(`(async () => {
    const $ = (id) => document.getElementById(id);
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const welcomeShown = !$("welcomeBar").classList.contains("hidden");
    const welcomeText = $("welcomeText").textContent.slice(0, 60);

    // a backup like the website's 💾 Back up makes: two finished steps, Free play code, one sound
    const wav = new Uint8Array(await (await fetch("samples/demo/bd/0.wav")).arrayBuffer());
    let bin = ""; for (const x of wav) bin += String.fromCharCode(x);
    const backup = {
      format: "tidalsteps-backup", version: 1, exported: "2026-12-01T10:00:00.000Z",
      progress: { lesson: 2, done: { "first-sound": true, "sequence": true }, codes: {}, play: '$: s("webkick*4")', wheel: null },
      sounds: [{ name: "webkick", files: [{ fileName: "kick.wav", type: "audio/wav", data: btoa(bin) }] }],
    };
    const dt = new DataTransfer();
    dt.items.add(new File([JSON.stringify(backup)], "tidalsteps-backup-2026-12-01.json", { type: "application/json" }));
    $("backupFile").files = dt.files;
    $("backupFile").dispatchEvent(new Event("change"));
    await wait(2500);
    const restored = {
      project: $("projectSelect").value,
      code: $("code").value,
      projectSounds: [...document.querySelectorAll("#projectSoundList .sound")].map((w) => w.firstChild.textContent),
      stepsDone: document.querySelectorAll(".lesson-link.done").length,
      toast: $("toast").textContent,
      welcomeHidden: $("welcomeBar").classList.contains("hidden"),
    };

    // a bad file is refused with a clear message
    const dt2 = new DataTransfer();
    dt2.items.add(new File(["{}"], "notes.json", { type: "application/json" }));
    $("backupFile").files = dt2.files;
    $("backupFile").dispatchEvent(new Event("change"));
    await wait(400);
    const badFileMessage = $("message").textContent.trim().slice(0, 80);

    // sounds an earlier version kept in the app's browser storage -> into the project
    await window.MySounds.add("oldsnare", [new File([wav], "snare.wav", { type: "audio/wav" })]);
    $("welcomeMoveBtn").click();
    await wait(1500);
    const moved = {
      projectSounds: [...document.querySelectorAll("#projectSoundList .sound")].map((w) => w.firstChild.textContent),
      leftInBrowserStorage: (await window.MySounds.list()).map((e) => e.name),
      toast: $("toast").textContent,
    };
    return { welcomeShown, welcomeText, restored, badFileMessage, moved };
  })()`);
  const dir = path.join(projects.ROOT, result.restored.project, "sounds");
  result.filesOnDisk = fs.existsSync(dir) ? fs.readdirSync(dir).flatMap((s) => fs.readdirSync(path.join(dir, s)).map((f) => `${s}/${f}`)) : [];
  return result;
}

// Outputs, fader, limiter and meter, measured inside the page.
async function testAudioOut(win) {
  return win.webContents.executeJavaScript(`(async () => {
    const wait = (ms) => new Promise((r) => setTimeout(r, ms));
    const A = window.AudioOut;
    const outs = await A.listOutputs();
    const ed = document.getElementById("code");
    ed.value = 'setcpm(120/4)\\n$: s("bd*4, hh*8, ~ sd").gain(1.4)\\n$: note("c2 c3").s("sawtooth")';
    ed.dispatchEvent(new Event("input"));
    document.getElementById("playBtn").click();
    const peak = async (ms) => { let m = -Infinity, red = 0; for (let t = 0; t < ms; t += 100) { await wait(100); const l = A.levels(); m = Math.max(m, ...l.ch.map((c) => c.db)); red = Math.min(red, l.limiting); } return [+m.toFixed(1), +red.toFixed(1)]; };
    await wait(300);
    const [loud, reduction] = await peak(1500);
    A.setVolumeDb(-24);
    await wait(300);
    const [quiet] = await peak(1200);
    A.setVolumeDb(0);
    // switch the main output to another device and back
    const other = outs.find((o) => !/default/i.test(o.label));
    let switched = null;
    if (other && A.canPick) { await A.setMain(other.id); switched = A.currentSink === other.id; await A.setMain(""); }
    document.getElementById("stopBtn").click();
    return { canPick: A.canPick, outputs: outs.map((o) => o.label), loudPeakDb: loud, limiterReductionDb: reduction, peakAtMinus24Db: quiet, switchedOutput: switched, backToDefault: A.currentSink === "" };
  })()`);
}

app.whenReady().then(() => {
  if (!fs.existsSync(path.join(WEB, "index.html"))) {
    dialog.showErrorBox("TidalSteps isn't built yet", "Run `npm run build` in the project folder (or `npm start` in desktop/, which builds first), then open the app again.");
    app.quit();
    return;
  }
  registerProjectIpc();
  registerDirtIpc();
  protocol.handle(SCHEME, (req) => {
    const u = new URL(req.url);
    // Project sounds: tidalsteps://project/<project>/sounds/<sound>/<file>
    if (u.host === "project") {
      const parts = u.pathname.split("/").filter(Boolean).map(decodeURIComponent);
      const file = parts.length >= 4 && parts[1] === "sounds" ? projects.soundFile(parts[0], parts.slice(2).join("/")) : null;
      if (!file) return new Response("Not found", { status: 404 });
      served.samples.add("project:" + parts.slice(2).join("/"));
      return net.fetch(pathToFileURL(file).toString());
    }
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
app.on("will-quit", () => dirt.close());
