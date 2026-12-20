import { mkdtemp, mkdir, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { findBrowserMapLeaks } from "./check-browser-maps.mjs";

describe("findBrowserMapLeaks", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(path.join(os.tmpdir(), "browser-maps-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const write = async (relative: string, content = "") => {
    await mkdir(path.dirname(path.join(dir, relative)), { recursive: true });
    await writeFile(path.join(dir, relative), content);
  };

  it("passes a tree with plain bundles and no maps", async () => {
    await write("static/chunks/app.js", "console.log(1);\n");
    await write("static/chunks/app.css", "body{}\n");

    await expect(findBrowserMapLeaks([path.join(dir, "static")])).resolves.toEqual([]);
  });

  it("reports a nested map file, including precompressed variants", async () => {
    await write("static/chunks/deep/app.js.map", "{}");
    await write("static/chunks/app.js.map.gz", "");

    const leaks = await findBrowserMapLeaks([path.join(dir, "static")]);

    expect(leaks).toHaveLength(2);
    expect(leaks.every((leak) => leak.endsWith("source map file"))).toBe(true);
  });

  it("reports a directive whose map is served beside the script", async () => {
    await write("static/chunks/app.js", "run();\n//# sourceMappingURL=app.js.map\n");
    await write("static/chunks/app.js.map", "{}");

    const leaks = await findBrowserMapLeaks([path.join(dir, "static")]);

    expect(leaks).toHaveLength(2);
    expect(leaks).toEqual(
      expect.arrayContaining([
        expect.stringMatching(/app\.js\.map: source map file$/),
        expect.stringMatching(/app\.js: sourceMappingURL directive$/),
      ]),
    );
  });

  it("reports an inline data: map, which embeds the sources", async () => {
    await write("static/chunks/app.js", "run();\n//# sourceMappingURL=data:application/json;base64,e30=\n");

    const leaks = await findBrowserMapLeaks([path.join(dir, "static")]);

    expect(leaks).toEqual([expect.stringMatching(/app\.js: sourceMappingURL directive$/)]);
  });

  it("allows a dangling directive whose map is not shipped", async () => {
    await write("static/chunks/vendor.mjs", "run();\n//# sourceMappingURL=vendor.mjs.map\n");

    await expect(findBrowserMapLeaks([path.join(dir, "static")])).resolves.toEqual([]);
  });

  it("ignores the directive text inside a string literal", async () => {
    await write("static/chunks/lib.js", 'const hint = "sourceMappingURL=x";\n');

    await expect(findBrowserMapLeaks([path.join(dir, "static")])).resolves.toEqual([]);
  });

  it("fails when a required output directory is missing", async () => {
    await expect(findBrowserMapLeaks([path.join(dir, "absent")])).rejects.toThrow(/browser output directory not found/);
  });
});
