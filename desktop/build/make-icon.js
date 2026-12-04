// Renders build/icon.svg to build/icon.png (1024 x 1024, transparent corners) with Electron itself.
// Run from desktop/:  npx electron build/make-icon.js
const { app, BrowserWindow } = require("electron");
const fs = require("node:fs");
const path = require("node:path");

app.dock && app.dock.hide();
app.whenReady().then(async () => {
  const svg = fs.readFileSync(path.join(__dirname, "icon.svg"), "utf8");
  const win = new BrowserWindow({
    width: 1024, height: 1024, show: false, frame: false, transparent: true,
    webPreferences: { offscreen: true, zoomFactor: 1 },
  });
  const html = `<!DOCTYPE html><html><body style="margin:0;background:transparent">${svg}</body></html>`;
  await win.loadURL("data:text/html;charset=utf-8," + encodeURIComponent(html));
  await new Promise((r) => setTimeout(r, 300));
  const img = await win.webContents.capturePage({ x: 0, y: 0, width: 1024, height: 1024 });
  const png = img.resize({ width: 1024, height: 1024 }).toPNG();
  fs.writeFileSync(path.join(__dirname, "icon.png"), png);
  console.log("wrote build/icon.png", img.getSize());
  app.quit();
});
