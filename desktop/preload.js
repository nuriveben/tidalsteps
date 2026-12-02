// Runs before the page. Gives the page a tiny, read-only way to know it is inside the Mac app.
const { contextBridge } = require("electron");

contextBridge.exposeInMainWorld("tidalstepsApp", {
  isApp: true,
  platform: process.platform,
});
