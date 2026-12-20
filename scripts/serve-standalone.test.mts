import { mkdtemp, mkdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { assembleStandalone } from "./serve-standalone.mjs";

describe("assembleStandalone", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "serve-standalone-"));
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  async function writeFiles(files: Record<string, string>) {
    for (const [relative, content] of Object.entries(files)) {
      await mkdir(path.dirname(path.join(root, relative)), { recursive: true });
      await writeFile(path.join(root, relative), content);
    }
  }

  it("fails with a pointer to pnpm build when the standalone server is missing", async () => {
    await writeFiles({ ".next/static/chunks/a.js": "a", "public/x.svg": "x" });

    expect(() => assembleStandalone(root)).toThrow(/pnpm build/);
  });

  it("copies static assets and public files next to the standalone server", async () => {
    await writeFiles({
      ".next/standalone/server.js": "server",
      ".next/static/chunks/a.js": "chunk",
      "public/x.svg": "icon",
    });

    const serverPath = assembleStandalone(root);

    expect(serverPath).toBe(path.join(root, ".next/standalone/server.js"));
    expect(await readFile(path.join(root, ".next/standalone/.next/static/chunks/a.js"), "utf8")).toBe("chunk");
    expect(await readFile(path.join(root, ".next/standalone/public/x.svg"), "utf8")).toBe("icon");
  });

  it("replaces a previous copy instead of keeping its stale chunks", async () => {
    await writeFiles({
      ".next/standalone/server.js": "server",
      ".next/standalone/.next/static/old.js": "stale",
      ".next/static/chunks/a.js": "chunk",
      "public/x.svg": "icon",
    });

    assembleStandalone(root);

    await expect(readFile(path.join(root, ".next/standalone/.next/static/old.js"), "utf8")).rejects.toThrow();
    expect(await readFile(path.join(root, ".next/standalone/.next/static/chunks/a.js"), "utf8")).toBe("chunk");
  });
});
