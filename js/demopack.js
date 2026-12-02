/*
 * TidalSteps demo pack: the few sounds that come with TidalSteps.
 * Every file is public domain (uzu-drumkit: Unlicense) or CC0 (VCSL), so
 * they can ship inside the app. Details: samples/demo/README.md.
 * Everything else is the user's own sounds (js/mysounds.js).
 *
 * Drums and arpy are lists (bd:0, bd:1 …). piano and bass are keyed by
 * note, so Strudel picks the nearest recording and re-pitches it.
 */
(function (root) {
  const list = (name, n) => Array.from({ length: n }, (_, i) => `${name}/${i}.wav`);
  const byNote = (name, notes) => Object.fromEntries(notes.map((x) => [x, `${name}/${x}.wav`]));

  const MAP = {
    bd: list("bd", 5),
    sd: list("sd", 4),
    hh: list("hh", 3),
    oh: list("oh", 4),
    cp: list("cp", 1),
    rim: list("rim", 1),
    tom: list("tom", 2),
    cr: list("cr", 1),
    rd: list("rd", 1),
    sh: list("sh", 1),
    arpy: list("arpy", 3),
    bass: byNote("bass", ["c1", "c2"]),
    piano: byNote("piano", ["c2", "c3", "c4", "c5", "c6"]),
  };

  root.DEMO_PACK = {
    map: MAP,
    names: Object.keys(MAP),
    // Loaded relative to the page, so it works on a web server and inside the Mac app alike.
    load() {
      const base = new URL("samples/demo/", document.baseURI).href;
      return root.samples(MAP, base);
    },
  };
})(typeof window !== "undefined" ? window : globalThis);
