// Runs before the page. Gives the page a small, fixed set of things it may ask the Mac app to do.
const { contextBridge, ipcRenderer, webUtils } = require("electron");

const call = (name) => (...args) => ipcRenderer.invoke("projects:" + name, ...args);

contextBridge.exposeInMainWorld("tidalstepsApp", {
  isApp: true,
  platform: process.platform,
  projects: {
    root: call("root"),
    list: call("list"),
    create: call("create"),
    open: call("open"),
    save: call("save"),
    snapshot: call("snapshot"),
    history: call("history"),
    readHistory: call("readHistory"),
    importSounds: call("importSounds"),
    scanSounds: call("scanSounds"),
    importGroups: call("importGroups"),
    importData: call("importData"),
    renameSound: call("renameSound"),
    removeSound: call("removeSound"),
    pickPaths: call("pickPaths"),
    reveal: call("reveal"),
  },
  // SuperDirt: the app sends OSC itself (no `npx @strudel/osc`).
  dirt: {
    connect: () => ipcRenderer.invoke("dirt:connect"),
    send: (data) => ipcRenderer.send("dirt:send", data),
  },
  // Files dropped on the window: find where they are on disk.
  pathForFile: (file) => webUtils.getPathForFile(file),
});
