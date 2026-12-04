/*
 * Projects on disk, for the Mac app.
 *
 *   ~/Documents/TidalSteps/<project>/
 *     main.strudel                    the code (plain text)
 *     history/<date>_<time>.strudel   a copy each time you press Play
 *     sounds/<sound>/<files>          your samples: <sound>:0, <sound>:1 …
 *
 * Everything the page asks for goes through these functions, which only
 * ever touch files inside the TidalSteps folder.
 */
const fs = require("node:fs/promises");
const fss = require("node:fs");
const path = require("node:path");

const AUDIO = /\.(wav|mp3|ogg|flac|m4a|aac|aif|aiff|opus|webm)$/i;
const HISTORY_KEEP = 300;

function rootDir(app) {
  return path.join(app.getPath("documents"), "TidalSteps");
}

// Project names are folder names: keep them readable but safe.
function cleanProjectName(name) {
  const n = String(name || "").replace(/[^\p{L}\p{N} _.-]/gu, "").replace(/^[\s.]+|\s+$/g, "").slice(0, 60);
  if (!n) throw new Error("Give the project a name using letters or numbers.");
  return n;
}

// Sound names must work in code: s("my_kick:2").
function cleanSoundName(name) {
  let n = String(name || "").toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9_]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 40);
  if (!n) n = "sound";
  if (!/^[a-z]/.test(n)) n = "s" + n;
  return n;
}

const naturalSort = (a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: "base" });

function makeProjects(app) {
  const ROOT = rootDir(app);

  function dirOf(name) {
    const dir = path.join(ROOT, cleanProjectName(name));
    if (path.dirname(dir) !== ROOT) throw new Error("Bad project name");
    return dir;
  }

  async function exists(p) {
    try { await fs.access(p); return true; } catch { return false; }
  }

  async function writeAtomic(file, text) {
    const tmp = file + ".tmp-" + process.pid;
    await fs.writeFile(tmp, text, "utf8");
    await fs.rename(tmp, file);
  }

  async function list() {
    await fs.mkdir(ROOT, { recursive: true });
    const out = [];
    for (const d of await fs.readdir(ROOT, { withFileTypes: true })) {
      if (!d.isDirectory() || d.name.startsWith(".")) continue;
      const file = path.join(ROOT, d.name, "main.strudel");
      try { out.push({ name: d.name, modified: (await fs.stat(file)).mtimeMs }); } catch { /* not a project */ }
    }
    return out.sort((a, b) => b.modified - a.modified);
  }

  async function create(name, code = "") {
    await fs.mkdir(ROOT, { recursive: true });
    const base = cleanProjectName(name);
    let n = base;
    for (let i = 2; await exists(path.join(ROOT, n)); i++) n = `${base} ${i}`;
    const dir = path.join(ROOT, n);
    await fs.mkdir(path.join(dir, "sounds"), { recursive: true });
    await fs.mkdir(path.join(dir, "history"), { recursive: true });
    await writeAtomic(path.join(dir, "main.strudel"), code);
    return n;
  }

  async function sounds(name) {
    const dir = path.join(dirOf(name), "sounds");
    const map = {};
    let entries = [];
    try { entries = await fs.readdir(dir, { withFileTypes: true }); } catch { return map; }
    for (const d of entries) {
      if (!d.isDirectory()) continue;
      const files = (await fs.readdir(path.join(dir, d.name))).filter((f) => AUDIO.test(f)).sort(naturalSort);
      if (files.length) map[d.name] = files.map((f) => `${d.name}/${f}`);
    }
    return map;
  }

  async function open(name) {
    const dir = dirOf(name);
    const code = await fs.readFile(path.join(dir, "main.strudel"), "utf8");
    return { name: path.basename(dir), code, sounds: await sounds(name) };
  }

  async function save(name, code) {
    await writeAtomic(path.join(dirOf(name), "main.strudel"), String(code));
  }

  function stamp(d = new Date()) {
    const p = (x, n = 2) => String(x).padStart(n, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}-${p(d.getSeconds())}-${p(d.getMilliseconds(), 3)}`;
  }

  async function historyFiles(name) {
    const dir = path.join(dirOf(name), "history");
    await fs.mkdir(dir, { recursive: true });
    return { dir, files: (await fs.readdir(dir)).filter((f) => f.endsWith(".strudel")).sort().reverse() };
  }

  // Called on every Play. Skips the copy if the code is the same as the last one.
  async function snapshot(name, code) {
    code = String(code);
    const { dir, files } = await historyFiles(name);
    if (files[0] && (await fs.readFile(path.join(dir, files[0]), "utf8")) === code) return null;
    const id = stamp() + ".strudel";
    await writeAtomic(path.join(dir, id), code);
    for (const old of files.slice(HISTORY_KEEP - 1)) await fs.rm(path.join(dir, old), { force: true });
    return id;
  }

  async function history(name) {
    const { dir, files } = await historyFiles(name);
    const out = [];
    for (const f of files) {
      const m = /^(\d{4})-(\d\d)-(\d\d)_(\d\d)-(\d\d)-(\d\d)/.exec(f);
      if (!m) continue;
      const code = await fs.readFile(path.join(dir, f), "utf8");
      // Preview: the first line that makes sound (skip comments and the tempo line), plus the tempo.
      const lines = code.split("\n").map((l) => l.trim());
      const tempo = /setc(pm|ps)\(([^)]*)\)/i.exec(code);
      const first = lines.find((l) => l && !l.startsWith("//") && !/^setc(pm|ps)\(/i.test(l)) || lines.find(Boolean) || "";
      const bpm = tempo && /cpm/i.test(tempo[1]) ? (() => { try { return Math.round(Function(`return (${tempo[2]})`)() * 4); } catch { return null; } })() : null;
      out.push({ id: f, time: new Date(+m[1], m[2] - 1, +m[3], +m[4], +m[5], +m[6]).getTime(), lines: lines.length, bpm, preview: first });
    }
    return out;
  }

  async function readHistory(name, id) {
    if (!/^[\w.-]+\.strudel$/.test(id)) throw new Error("Bad history id");
    return fs.readFile(path.join(dirOf(name), "history", id), "utf8");
  }

  /*
   * Add sounds from files or folders (picked in a dialog or dropped on the window).
   * - a folder with sub-folders: each sub-folder becomes one sound (like Tidal's Dirt-Samples)
   * - a folder with audio files: the folder becomes one sound, its files are :0, :1 …
   * - a loose audio file: it becomes its own sound, named after the file
   */
  // Step 1: look at what was picked or dropped and suggest a sound name for each group. Copies nothing.
  async function scanSounds(paths) {
    const groups = new Map(); // suggested sound name -> [source files]
    const add = (sound, files) => {
      if (!files.length) return;
      const key = cleanSoundName(sound);
      groups.set(key, [...(groups.get(key) || []), ...files]);
    };
    const audioIn = async (dir) => (await fs.readdir(dir)).filter((f) => AUDIO.test(f) && !f.startsWith(".")).sort(naturalSort).map((f) => path.join(dir, f));

    for (const p of paths) {
      const st = await fs.stat(p);
      if (st.isDirectory()) {
        add(path.basename(p), await audioIn(p));
        for (const d of await fs.readdir(p, { withFileTypes: true })) {
          if (d.isDirectory() && !d.name.startsWith(".")) add(d.name, await audioIn(path.join(p, d.name)));
        }
      } else if (AUDIO.test(p)) {
        add(path.basename(p).replace(/\.[^.]+$/, ""), [p]);
      }
    }
    return [...groups].map(([sound, files]) => ({ sound, files }));
  }

  // Step 2: copy each group into sounds/<name>/, using the names the user chose.
  // Files go after any the sound already has, so :0, :1 … keep their meaning.
  async function importGroups(name, groups) {
    const target = path.join(dirOf(name), "sounds");
    await fs.mkdir(target, { recursive: true });
    const merged = new Map();
    for (const g of groups) {
      const files = (g.files || []).filter((f) => AUDIO.test(f) && path.isAbsolute(f));
      if (!files.length) continue;
      const key = cleanSoundName(g.sound);
      merged.set(key, [...(merged.get(key) || []), ...files]);
    }
    const added = [];
    for (const [sound, files] of merged) {
      const dir = path.join(target, sound);
      await fs.mkdir(dir, { recursive: true });
      const have = (await fs.readdir(dir)).filter((f) => AUDIO.test(f));
      let i = have.length;
      for (const src of files) {
        // Keep the original name after a number, so the order (:0, :1 …) is clear in Finder.
        const dest = path.join(dir, `${String(i).padStart(3, "0")}_${path.basename(src).replace(/[^\w.-]+/g, "_")}`);
        await fs.copyFile(src, dest, fss.constants.COPYFILE_EXCL);
        i++;
      }
      added.push({ sound, files: files.length });
    }
    return { added, sounds: await sounds(name) };
  }

  // Sounds that arrive as bytes rather than files on disk: from a backup file, or the browser
  // storage of an earlier version. groups: [{ sound, files: [{ fileName, type, data: Uint8Array }] }]
  const EXT_FOR_TYPE = { "audio/wav": ".wav", "audio/x-wav": ".wav", "audio/wave": ".wav", "audio/mpeg": ".mp3", "audio/mp3": ".mp3", "audio/ogg": ".ogg", "audio/flac": ".flac", "audio/x-flac": ".flac", "audio/mp4": ".m4a", "audio/x-m4a": ".m4a", "audio/aac": ".aac", "audio/aiff": ".aif", "audio/x-aiff": ".aif", "audio/webm": ".webm", "audio/opus": ".opus" };
  const MAX_BYTES = 15 * 1024 * 1024;
  async function importData(name, groups) {
    const target = path.join(dirOf(name), "sounds");
    await fs.mkdir(target, { recursive: true });
    const added = [];
    for (const g of Array.isArray(groups) ? groups : []) {
      const sound = cleanSoundName(g && g.sound);
      const files = (g && Array.isArray(g.files) ? g.files : []).filter((f) => f && f.data instanceof Uint8Array && f.data.length && f.data.length <= MAX_BYTES);
      if (!sound || !files.length) continue;
      const dir = path.join(target, sound);
      await fs.mkdir(dir, { recursive: true });
      let i = (await fs.readdir(dir)).filter((f) => AUDIO.test(f)).length;
      let n = 0;
      for (const f of files) {
        let base = path.basename(String(f.fileName || "sound")).replace(/[^\w.-]+/g, "_").slice(0, 80) || "sound";
        if (!AUDIO.test(base)) {
          const ext = EXT_FOR_TYPE[String(f.type || "").split(";")[0].toLowerCase()];
          if (!ext) continue; // not a sound we know how to name
          base += ext;
        }
        await fs.writeFile(path.join(dir, `${String(i).padStart(3, "0")}_${base}`), f.data, { flag: "wx" });
        i++; n++;
      }
      if (n) added.push({ sound, files: n });
    }
    return { added, sounds: await sounds(name) };
  }

  // Both steps at once, keeping the suggested names (used by the self-test).
  async function importSounds(name, paths) {
    return importGroups(name, await scanSounds(paths));
  }

  // Rename a project sound: renames its folder. If the new name already exists, the files are added after its own.
  async function renameSound(name, from, to) {
    const base = path.join(dirOf(name), "sounds");
    const a = cleanSoundName(from), b = cleanSoundName(to);
    if (a === b) return { sound: b, sounds: await sounds(name) };
    const src = path.join(base, a), dest = path.join(base, b);
    if (!(await exists(src))) throw new Error(`There's no sound called “${a}” in this project.`);
    if (!(await exists(dest))) {
      await fs.rename(src, dest);
    } else {
      const have = (await fs.readdir(dest)).filter((f) => AUDIO.test(f)).length;
      const files = (await fs.readdir(src)).filter((f) => AUDIO.test(f)).sort(naturalSort);
      for (const [i, f] of files.entries()) {
        await fs.rename(path.join(src, f), path.join(dest, `${String(have + i).padStart(3, "0")}_${f.replace(/^\d{3}_/, "")}`));
      }
      await fs.rm(src, { recursive: true, force: true });
    }
    return { sound: b, sounds: await sounds(name) };
  }

  async function removeSound(name, sound) {
    const dir = path.join(dirOf(name), "sounds", cleanSoundName(sound));
    if (path.dirname(dir) !== path.join(dirOf(name), "sounds")) throw new Error("Bad sound name");
    await fs.rm(dir, { recursive: true, force: true });
    return sounds(name);
  }

  // For the tidalsteps://project/<name>/sounds/... address: map to a file, or null if it's outside the project.
  function soundFile(projectName, rel) {
    const base = path.join(dirOf(projectName), "sounds");
    const file = path.normalize(path.join(base, rel));
    return file.startsWith(base + path.sep) && AUDIO.test(file) ? file : null;
  }

  return { ROOT, list, create, open, save, snapshot, history, readHistory, scanSounds, importGroups, importData, importSounds, renameSound, removeSound, soundFile, dirOf };
}

module.exports = { makeProjects, cleanSoundName, cleanProjectName };
