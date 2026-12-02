// Phase 0 spike runner. Opens one window, runs the tests in spike.html,
// prints every "RESULT {...}" line from the page, then quits.
const { app, BrowserWindow, session } = require("electron");
const path = require("path");

app.commandLine.appendSwitch("autoplay-policy", "no-user-gesture-required");

app.whenReady().then(() => {
  // allow device enumeration / output selection without prompts
  session.defaultSession.setPermissionCheckHandler(() => true);
  session.defaultSession.setPermissionRequestHandler((_wc, perm, cb) => cb(perm !== "media"));

  const win = new BrowserWindow({ width: 720, height: 520, title: "TidalSteps spike", backgroundColor: "#0b1418" });
  win.webContents.on("console-message", (e) => {
    const msg = e.message ?? arguments[2];
    if (typeof msg !== "string") return;
    if (msg.startsWith("RESULT ")) console.log(msg.slice(7));
    if (msg === "SPIKE DONE") setTimeout(() => app.quit(), 200);
  });
  win.loadFile(path.join(__dirname, "spike.html"), { query: { tests: process.env.SPIKE_TESTS || "devices,timing,dual" } });
  setTimeout(() => { console.log(JSON.stringify({ error: "timeout" })); app.quit(); }, 180000);
});
