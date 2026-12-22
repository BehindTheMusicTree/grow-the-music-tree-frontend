#!/usr/bin/env node
// Fails the build when a directory served to browsers still carries source maps or
// sourceMappingURL directives, which would expose the original sources.
import { readdir, readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const MAP_FILE = /\.map(\.(gz|br))?$/;
const SCRIPT_OR_STYLE = /\.(js|mjs|css)$/;
const MAPPING_DIRECTIVE = /^\s*(?:\/\/[#@]|\/\*[#@])\s*sourceMappingURL=(\S+?)\s*(?:\*\/)?\s*$/gm;

async function* walk(dir) {
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) yield* walk(full);
    else if (entry.isFile()) yield full;
  }
}

// A directive only exposes sources when its map is served: an inline data: map always is, and a
// file map is when it exists beside the script. Vendored bundles can keep dangling directives.
async function exposesMap(file) {
  const content = await readFile(file, "utf8");
  for (const [, target] of content.matchAll(MAPPING_DIRECTIVE)) {
    if (target.startsWith("data:")) return true;
    const mapPath = path.resolve(path.dirname(file), target.split(/[?#]/)[0]);
    if (await stat(mapPath).then((s) => s.isFile(), () => false)) return true;
  }
  return false;
}

export async function findBrowserMapLeaks(roots) {
  const leaks = [];
  for (const root of roots) {
    // A missing root means the build did not produce what the image copies: fail, do not pass silently.
    const info = await stat(root).catch(() => null);
    if (!info?.isDirectory()) throw new Error(`browser output directory not found: ${root}`);
    for await (const file of walk(root)) {
      if (MAP_FILE.test(file)) {
        leaks.push(`${file}: source map file`);
        continue;
      }
      if (SCRIPT_OR_STYLE.test(file) && (await exposesMap(file))) {
        leaks.push(`${file}: sourceMappingURL directive`);
      }
    }
  }
  return leaks;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const roots = process.argv.slice(2);
  if (roots.length === 0) {
    console.error("usage: check-browser-maps.mjs <dir> [<dir>...]");
    process.exit(2);
  }
  try {
    const leaks = await findBrowserMapLeaks(roots);
    if (leaks.length > 0) {
      console.error(`Browser-served source maps found:\n${leaks.join("\n")}`);
      process.exit(1);
    }
    console.log(`No browser source maps in: ${roots.join(", ")}`);
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(2);
  }
}
