// Copies the Grow home-screen PNGs from the pinned brand package into public/.
// Next.js serves static image imports from /_next/static/media only when they
// are referenced from the app tree, so the manifest needs plain public files.
import { copyFile, mkdir } from "node:fs/promises";
import { createRequire } from "node:module";
import path from "node:path";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const outDir = path.join(root, "public", "icons", "grow");

await mkdir(outDir, { recursive: true });
for (const size of ["192", "512"]) {
  const source = require.resolve(`@behindthemusictree/brand/favicons/grow-the-music-tree/home-${size}.png`);
  await copyFile(source, path.join(outDir, `home-${size}.png`));
}
