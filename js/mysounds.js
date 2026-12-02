/*
 * My sounds — learners' own samples
 * ---------------------------------
 * Audio files the learner uploads are kept in this browser (IndexedDB). Nothing
 * is uploaded to any server. Each upload gets a name, and every file in it gets
 * a number, exactly like the built-in sounds:
 *
 *   s("myname")  s("myname:1")  n("0 1 2").s("myname")
 *
 * Files are handed to Strudel as blob: URLs through the normal samples() function.
 */
(function () {
  const DB_NAME = "tidalsteps";
  const STORE = "sounds";
  const MAX_FILE_MB = 15;
  const MAX_FILES = 64;

  let dbPromise = null;
  function db() {
    dbPromise ||= new Promise((resolve, reject) => {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE, { keyPath: "name" });
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    return dbPromise;
  }
  function tx(mode, fn) {
    return db().then((d) => new Promise((resolve, reject) => {
      const t = d.transaction(STORE, mode);
      const out = fn(t.objectStore(STORE));
      t.oncomplete = () => resolve(out && "result" in out ? out.result : undefined);
      t.onerror = () => reject(t.error);
      t.onabort = () => reject(t.error || new Error("Saving was cancelled — the browser may be out of space."));
    }));
  }

  const urls = new Map(); // name -> [blob urls] registered this session

  // A name must work inside mini-notation: s("myname:2")
  function cleanName(raw) {
    return String(raw || "")
      .toLowerCase()
      .replace(/\.[a-z0-9]+$/, "")      // drop file extension
      .replace(/[^a-z0-9_]+/g, "_")     // spaces, dashes… -> _
      .replace(/^[^a-z]+/, "")          // must start with a letter
      .replace(/_+/g, "_")
      .replace(/_$/, "")
      .slice(0, 24);
  }

  // Is this name already a built-in (not one of ours)?
  function isBuiltIn(name) {
    const map = window.soundMap && window.soundMap.get ? window.soundMap.get() : {};
    return !!map[name] && !urls.has(name);
  }

  async function list() {
    const all = (await tx("readonly", (s) => s.getAll())) || [];
    return all.sort((a, b) => a.added - b.added);
  }

  async function register(entries) {
    if (!window.samples) return;
    const map = {};
    for (const e of entries) {
      (urls.get(e.name) || []).forEach((u) => URL.revokeObjectURL(u));
      const list = e.files.map((f) => URL.createObjectURL(f.blob));
      urls.set(e.name, list);
      map[e.name] = list;
    }
    if (Object.keys(map).length) await window.samples(map);
  }

  // Load everything saved earlier (call once the audio engine is ready).
  async function registerAll() {
    try { await register(await list()); } catch (e) { console.warn("[my sounds]", e); }
  }

  // Check that each file is real, playable audio before saving it.
  async function validate(files) {
    if (!files.length) throw new Error("Choose at least one audio file.");
    if (files.length > MAX_FILES) throw new Error(`That's a lot of files! Add up to ${MAX_FILES} at a time.`);
    const ac = window.getAudioContext ? window.getAudioContext() : new AudioContext();
    for (const f of files) {
      if (f.size > MAX_FILE_MB * 1024 * 1024) throw new Error(`“${f.name}” is bigger than ${MAX_FILE_MB} MB. Short sounds work best — try trimming it.`);
      try {
        await ac.decodeAudioData(await f.arrayBuffer());
      } catch {
        throw new Error(`“${f.name}” doesn't look like an audio file I can play. Try WAV, MP3, OGG, FLAC or M4A.`);
      }
    }
  }

  async function add(rawName, fileList, { replace = false } = {}) {
    const name = cleanName(rawName);
    if (!name) throw new Error("Give your sounds a name that starts with a letter, like “mykick”.");
    if (isBuiltIn(name)) throw new Error(`“${name}” is already the name of a built-in sound. Pick a different name, like “my${name}”.`);
    const files = [...fileList].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    await validate(files);
    const existing = (await tx("readonly", (s) => s.get(name))) || null;
    if (existing && !replace) throw Object.assign(new Error(`You already have sounds called “${name}”.`), { code: "exists", name });
    const entry = {
      name,
      added: existing ? existing.added : Date.now(),
      files: files.map((f) => ({ fileName: f.name, type: f.type, blob: f })),
    };
    await tx("readwrite", (s) => s.put(entry));
    await register([entry]);
    return entry;
  }

  async function remove(name) {
    await tx("readwrite", (s) => s.delete(name));
    (urls.get(name) || []).forEach((u) => URL.revokeObjectURL(u));
    urls.delete(name);
    // forget it in Strudel too, so it reports "sound not found" instead of failing to load
    if (window.soundMap && window.soundMap.setKey) window.soundMap.setKey(name, undefined);
  }

  window.MySounds = { list, add, remove, registerAll, cleanName, isOwn: (name) => urls.has(name) };
})();
