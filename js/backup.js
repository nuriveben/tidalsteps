/*
 * Backups: one file with your lesson progress, your code and your own sounds.
 *
 * The website and the Mac app keep their data in different places (the browser's storage vs. the
 * app's storage and ~/Documents/TidalSteps), and neither can read the other's. A backup file is
 * how you move everything across: 💾 Back up on the website, then Restore in the app. It also
 * works between two browsers or two Macs.
 *
 * The file is plain JSON. Sounds are inside it as base64, so it can be a few MB.
 */
import { MySounds } from "./mysounds.js";

export const FORMAT = "tidalsteps-backup";
const VERSION = 1;
const MAX_FILE_BYTES = 15 * 1024 * 1024;

function toB64(buf) {
  const bytes = new Uint8Array(buf);
  let s = "";
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}
function fromB64(s) {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

// progress = what app.js saves: { lesson, lessonId, done, codes, play, wheel, output }
export async function makeBackup(progress) {
  const sounds = [];
  let entries = [];
  try { entries = await MySounds.list(); } catch {}
  for (const e of entries) {
    sounds.push({
      name: e.name,
      files: await Promise.all(e.files.map(async (f) => ({
        fileName: f.fileName,
        type: f.type || f.blob.type || "",
        data: toB64(await f.blob.arrayBuffer()),
      }))),
    });
  }
  return { format: FORMAT, version: VERSION, exported: new Date().toISOString(), progress, sounds };
}

export async function downloadBackup(progress) {
  const backup = await makeBackup(progress);
  const blob = new Blob([JSON.stringify(backup)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `tidalsteps-backup-${backup.exported.slice(0, 10)}.json`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 10000);
  return { steps: Object.keys(progress.done || {}).length, sounds: backup.sounds.length, mb: blob.size / 1048576 };
}

// Read and check a backup file. Sounds come back as bytes: { name, files: [{ fileName, type, bytes }] }.
export async function readBackup(file) {
  let b;
  try { b = JSON.parse(await file.text()); } catch { b = null; }
  if (!b || b.format !== FORMAT) throw new Error(`“${file.name}” isn't a TidalSteps backup. On the website, click 💾 Back up at the bottom of the lesson list to make one.`);
  if (b.version > VERSION) throw new Error("This backup was made by a newer TidalSteps. Update TidalSteps and try again.");
  const p = b.progress && typeof b.progress === "object" ? b.progress : {};
  const obj = (o) => (o && typeof o === "object" && !Array.isArray(o) ? o : {});
  const str = (s) => (typeof s === "string" ? s : null);
  const progress = {
    lesson: Number.isInteger(p.lesson) && p.lesson >= 0 ? p.lesson : 0,
    lessonId: str(p.lessonId),
    done: Object.fromEntries(Object.entries(obj(p.done)).filter(([, v]) => v === true)),
    codes: Object.fromEntries(Object.entries(obj(p.codes)).filter(([, v]) => typeof v === "string")),
    play: str(p.play),
    wheel: str(p.wheel),
  };
  const sounds = [];
  for (const s of Array.isArray(b.sounds) ? b.sounds : []) {
    const name = MySounds.cleanName(s && s.name);
    if (!name) continue;
    const files = [];
    for (const f of Array.isArray(s.files) ? s.files : []) {
      if (!f || typeof f.data !== "string") continue;
      let bytes;
      try { bytes = fromB64(f.data); } catch { continue; }
      if (!bytes.length || bytes.length > MAX_FILE_BYTES) continue;
      files.push({ fileName: String(f.fileName || `${name}.wav`).slice(0, 120), type: String(f.type || ""), bytes });
    }
    if (files.length) sounds.push({ name, files });
  }
  return { exported: str(b.exported), progress, sounds };
}

// Lessons: finished steps from both; for each step your own edited code wins over the backup's.
// indexOf turns a saved position ({ lesson, lessonId }) into a lesson number.
export function mergeLessons(current, incoming, indexOf = (p) => p.lesson) {
  const haveProgress = Object.keys(current.done || {}).length > 0;
  return {
    done: { ...incoming.done, ...current.done },
    codes: { ...incoming.codes, ...current.codes },
    lesson: haveProgress ? current.lesson : indexOf(incoming),
  };
}
