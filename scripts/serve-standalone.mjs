import { cpSync, existsSync, rmSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

/** Copies .next/static and public into .next/standalone, replacing earlier copies so stale chunks are never served.
 *  Returns the path of the standalone server. Throws when `pnpm build` has not produced it. */
export function assembleStandalone(root) {
  const standalone = path.join(root, ".next", "standalone");
  const serverPath = path.join(standalone, "server.js");
  if (!existsSync(serverPath)) {
    throw new Error(`No standalone build at ${serverPath}: run \`pnpm build\` first`);
  }
  const copies = [
    [path.join(root, ".next", "static"), path.join(standalone, ".next", "static")],
    [path.join(root, "public"), path.join(standalone, "public")],
  ];
  for (const [source, destination] of copies) {
    rmSync(destination, { recursive: true, force: true });
    cpSync(source, destination, { recursive: true });
  }
  return serverPath;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === path.resolve(process.argv[1])) {
  const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  let serverPath;
  try {
    serverPath = assembleStandalone(root);
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  // Import rather than spawn: the server runs in this process, so Playwright's shutdown signal reaches it directly.
  await import(pathToFileURL(serverPath).href);
}
