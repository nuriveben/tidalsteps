/*
 * Vite builds the website and the Mac app's page into dist/.
 *
 *   npm run dev     local server with reload, http://localhost:5173
 *   npm run build   dist/  (what the Mac app loads, and what you'd put on a web host)
 *
 * js/app.js and everything it imports are bundled. Two folders are copied as they are:
 * vendor/ (Strudel's own build, loaded as a plain script) and samples/ (the demo pack).
 */
import { cpSync } from "node:fs";
import { defineConfig } from "vite";

const COPY = ["vendor", "samples"];

export default defineConfig({
  base: "./", // relative paths, so dist/ works from any folder and from the app's tidalsteps:// pages
  server: { port: 5173, strictPort: true },
  build: {
    outDir: "dist",
    emptyOutDir: true,
    target: "es2022",
    sourcemap: true,
  },
  plugins: [
    {
      name: "tidalsteps-copy-static",
      apply: "build",
      closeBundle() {
        for (const dir of COPY) cpSync(dir, `dist/${dir}`, { recursive: true });
      },
    },
  ],
});
