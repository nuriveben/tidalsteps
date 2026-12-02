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
const { app, BrowserWindow, protocol, net, session, shell, ipcMain, dialog } = require("electron");
const path = require("node:path");
const os = require("node:os");
const fs = require("node:fs");
const { pathToFileURL } = require("node:url");
const { makeProjects } = require("./projects");

const ROOT = path.resolve(__dirname, "..");
// Only these parts of the project are served to the page.
const SERVED = ["index.html", "css", "js", "vendor", "samples"];
const SCHEME = "tidalsteps";
const START_URL = `${SCHEME}://app/index.html`;
const OFFLINE = process.env.TIDALSTEPS_OFFLINE === "1";
const SELFTEST = process.env.TIDALSTEPS_SELFTEST === "1";

app.setName("TidalSteps");

// The self-test never touches your real projects or settings.
if (SELFTEST) {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "tidalsteps-selftest-"));
  app.setPath("documents", path.join(tmp, "Documents"));
  app.setPath("userData", path.join(tmp, "userData"));
}
const projects = makeProjects(app);

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

const served = { files: 0, samples: new Set() };
let selftestPick = null;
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

      // Projects: a sound folder with two sub-folders, autosave, history on Play.
      const kit = path.join(app.getPath("documents"), "..", "mykit");
      for (const [sound, src] of [["kick", "bd"], ["snare", "sd"]]) {
        fs.mkdirSync(path.join(kit, sound), { recursive: true });
        for (const f of ["0.wav", "1.wav"]) fs.copyFileSync(path.join(ROOT, "samples/demo", src, f), path.join(kit, sound, `My ${sound} ${f}`));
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
        await new Promise((r) => setTimeout(r, 600));
        fs.writeFileSync(process.env.TIDALSTEPS_SHOT.replace(/\.png$/, "-2.png"), (await win.webContents.capturePage()).toPNG());
      }
      const onDisk = fs.readFileSync(path.join(projects.ROOT, proj.project, "main.strudel"), "utf8");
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

app.whenReady().then(() => {
  registerProjectIpc();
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
