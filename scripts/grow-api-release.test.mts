import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import os from "node:os";
import path from "node:path";
import { promisify } from "node:util";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  createNpmRegistry,
  findViolations,
  GROW_API_PACKAGE,
  prepareRelease,
  updatePnpmLockfile,
} from "./grow-api-release.mjs";

const run = promisify(execFile);
const PRERELEASE = "19.0.0-next.2";
const SOURCE = "04840754115a157411334afcd0049f91fef4f300";

type Options = { pin?: string; peer?: string; minVersion?: string };

const manifests = ({ pin = "19.0.0", peer = ">=19.0.0 <20.0.0", minVersion = "19.0.0" }: Options = {}) => [
  { file: "package.json", pkg: { growApi: { minVersion }, dependencies: { [GROW_API_PACKAGE]: pin } } },
  {
    file: "packages/grow-core/package.json",
    pkg: { devDependencies: { [GROW_API_PACKAGE]: pin }, peerDependencies: { [GROW_API_PACKAGE]: peer } },
  },
];

const lockfile = (...versions: string[]) =>
  versions.map((version) => `  '${GROW_API_PACKAGE}@${version}':\n  '${GROW_API_PACKAGE}@${version}(zod@4.6.7)':\n`).join("");

describe("findViolations", () => {
  const check = (options?: Options, locked = lockfile(options?.pin ?? "19.0.0")) =>
    findViolations({ manifests: manifests(options), lockfile: locked });

  it("accepts aligned stable pins", () => {
    expect(check()).toEqual([]);
    expect(check({ minVersion: "19.2.0" })).toEqual([]);
  });

  it("accepts a repository without the grow API dependency", () => {
    const pkg = { growApi: { minVersion: "15.0.0" }, dependencies: { react: "19.0.0" } };
    expect(findViolations({ manifests: [{ file: "package.json", pkg }], lockfile: "" })).toEqual([]);
  });

  it("rejects a prerelease in every field and in the lockfile", () => {
    const violations = check({ pin: PRERELEASE, peer: `>=${PRERELEASE} <20.0.0` });
    expect(violations).toHaveLength(4);
    expect(violations.join("\n")).toContain("packages/grow-core/package.json: devDependencies");
  });

  it("rejects a range or a tag", () => {
    expect(check({ pin: "^19.0.0" })).not.toEqual([]);
    expect(check({ pin: "next" })).not.toEqual([]);
  });

  it("rejects a stale peer range", () => {
    expect(check({ peer: ">=18.0.0 <20.0.0" })).toEqual([expect.stringContaining("peerDependencies")]);
  });

  it("rejects a lockfile that differs from the pin", () => {
    expect(check({}, lockfile("19.0.1"))).toEqual([expect.stringContaining("19.0.1")]);
    expect(check({}, lockfile("19.0.0", PRERELEASE))).toEqual([expect.stringContaining(PRERELEASE)]);
    expect(check({}, "")).toEqual([expect.stringContaining("no ")]);
  });

  it("rejects a minimum below the pin, comparing numbers", () => {
    expect(check({ minVersion: "9.0.0" })).toEqual([expect.stringContaining("below")]);
  });
});

describe("prepareRelease", () => {
  let root: string;

  beforeEach(async () => {
    root = await mkdtemp(path.join(os.tmpdir(), "grow-api-release-"));
    await mkdir(path.join(root, "packages/grow-core"), { recursive: true });
  });

  afterEach(async () => {
    await rm(root, { recursive: true, force: true });
  });

  const writeWorkspace = async (options: Options = {}) => {
    const { pin = PRERELEASE, peer = `>=${PRERELEASE} <20.0.0`, minVersion } = options;
    for (const { file, pkg } of manifests({ pin, peer, minVersion })) {
      await writeFile(path.join(root, file), `${JSON.stringify(pkg, null, 2)}\n`);
    }
    await writeFile(path.join(root, "pnpm-lock.yaml"), lockfile(pin));
  };

  const read = () =>
    Promise.all(
      ["package.json", "packages/grow-core/package.json", "pnpm-lock.yaml"].map((file) =>
        readFile(path.join(root, file), "utf8"),
      ),
    );

  const fakeRegistry = (stables: Record<string, string[]>) => ({
    manifest: async () => ({ growApi: { apiVersion: "19.0.0" }, growApiSource: SOURCE }),
    versions: async () => ["0.0.0-stage", PRERELEASE, ...Object.keys(stables)],
    contractMap: async (version: string) => ({ apiVersion: version, sources: stables[version] }),
  });

  const fakeLockfileUpdate = async (directory: string) => {
    const pkg = JSON.parse(await readFile(path.join(directory, "package.json"), "utf8"));
    await writeFile(path.join(directory, "pnpm-lock.yaml"), lockfile(pkg.dependencies[GROW_API_PACKAGE]));
  };

  const prepare = (stables: Record<string, string[]>, updateLockfile = fakeLockfileUpdate) =>
    prepareRelease({ root, registry: fakeRegistry(stables), updateLockfile });

  const expectPinned = async (version: string, minVersion = version) => {
    const [rootManifest, coreManifest] = (await read()).slice(0, 2).map((content) => JSON.parse(content));
    expect(rootManifest.dependencies[GROW_API_PACKAGE]).toBe(version);
    expect(rootManifest.growApi.minVersion).toBe(minVersion);
    expect(coreManifest.devDependencies[GROW_API_PACKAGE]).toBe(version);
    expect(coreManifest.peerDependencies[GROW_API_PACKAGE]).toBe(`>=${version} <20.0.0`);
  };

  it("adopts the stable release that contains the pinned source, then changes nothing", async () => {
    await writeWorkspace();

    await expect(prepare({ "19.0.0": [SOURCE] })).resolves.toMatchObject({ version: "19.0.0", changed: true });
    await expectPinned("19.0.0");
    await expect(prepare({ "19.0.0": [SOURCE] })).resolves.toMatchObject({ changed: false });
  });

  it("prefers the confirmed release to the predicted one", async () => {
    await writeWorkspace();

    await prepare({ "19.0.0": ["other"], "19.1.0": [SOURCE] });

    await expectPinned("19.1.0");
  });

  it("ignores a newer unrelated release", async () => {
    await writeWorkspace();

    await prepare({ "19.0.0": [SOURCE], "19.1.0": ["other"] });

    await expectPinned("19.0.0");
  });

  it("never lowers the minimum", async () => {
    await writeWorkspace({ minVersion: "19.2.0" });

    await prepare({ "19.0.0": [SOURCE] });

    await expectPinned("19.0.0", "19.2.0");
  });

  it.each<[string, Record<string, string[]>, string]>([
    ["no stable release", {}, "No stable"],
    ["no stable containing the source", { "19.0.0": ["other"] }, "No stable"],
    ["two releases containing the source", { "19.0.0": [SOURCE], "19.0.1": [SOURCE] }, "Ambiguous"],
    ["an incompatible major", { "20.0.0": [SOURCE] }, "major 19"],
  ])("stops without touching files on %s", async (_name, stables, message) => {
    await writeWorkspace();
    const before = await read();

    await expect(prepare(stables)).rejects.toThrow(message);
    await expect(read()).resolves.toEqual(before);
  });

  it("stops on a release without a contract map", async () => {
    await writeWorkspace();

    await expect(prepare({ "19.0.0": undefined as unknown as string[] })).rejects.toThrow("Invalid contract map");
  });

  it("restores the files when the lockfile update fails", async () => {
    await writeWorkspace();
    const before = await read();

    const failing = async () => {
      throw new Error("pnpm failed");
    };

    await expect(prepare({ "19.0.0": [SOURCE] }, failing)).rejects.toThrow("pnpm failed");
    await expect(read()).resolves.toEqual(before);
  });
});

describe("prepareRelease with npm and pnpm", () => {
  let directory: string;
  let server: Server;

  beforeEach(async () => {
    directory = await mkdtemp(path.join(os.tmpdir(), "grow-api-registry-"));
  });

  afterEach(async () => {
    vi.unstubAllEnvs();
    server.close();
    await rm(directory, { recursive: true, force: true });
  });

  const pack = async (version: string, extra: object, contractMap?: object) => {
    const source = path.join(directory, "sources", version);
    await mkdir(path.join(source, "dist"), { recursive: true });
    const manifest = { name: GROW_API_PACKAGE, version, ...extra };
    await writeFile(path.join(source, "package.json"), JSON.stringify(manifest));
    if (contractMap) await writeFile(path.join(source, "dist/contract-map.json"), JSON.stringify(contractMap));
    const { stdout } = await run("npm", ["pack", "--pack-destination", directory, "--silent"], { cwd: source });
    const file = stdout.trim();
    const integrity = `sha512-${createHash("sha512")
      .update(await readFile(path.join(directory, file)))
      .digest("base64")}`;
    return { manifest, file, integrity };
  };

  const serve = async (releases: Awaited<ReturnType<typeof pack>>[]) => {
    server = createServer(async (request, response) => {
      const url = decodeURIComponent(request.url ?? "");
      const origin = `http://${request.headers.host}`;
      const tarball = releases.find(({ file }) => url === `/tarballs/${file}`);
      if (tarball) return response.end(await readFile(path.join(directory, tarball.file)));
      if (!url.startsWith(`/${GROW_API_PACKAGE}`)) return response.writeHead(404).end("{}");
      const versions = Object.fromEntries(
        releases.map(({ manifest, file, integrity }) => [
          manifest.version,
          { ...manifest, dist: { tarball: `${origin}/tarballs/${file}`, integrity } },
        ]),
      );
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify({
          name: GROW_API_PACKAGE,
          "dist-tags": { latest: releases.at(-1)!.manifest.version },
          versions,
          time: Object.fromEntries(releases.map(({ manifest }) => [manifest.version, "2020-01-01T00:00:00.000Z"])),
        }),
      );
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}/`;
  };

  it("resolves a prerelease into a lockfile that installs frozen", { timeout: 120_000 }, async () => {
    const registry = await serve([
      await pack(PRERELEASE, { growApi: { apiVersion: "19.0.0" }, growApiSource: SOURCE }),
      await pack("19.0.0", {}, { apiVersion: "19.0.0", sources: [SOURCE] }),
    ]);
    // pnpm test exports the real registry, which would override the fixture's .npmrc.
    for (const name of ["npm_config_registry", "pnpm_config_registry"]) vi.stubEnv(name, registry);
    vi.stubEnv("npm_config_cache", path.join(directory, "npm-cache"));

    const root = path.join(directory, "workspace");
    await mkdir(path.join(root, "packages/grow-core"), { recursive: true });
    await writeFile(path.join(root, ".npmrc"), `registry=${registry}\n@behindthemusictree:registry=${registry}\n`);
    await writeFile(
      path.join(root, "pnpm-workspace.yaml"),
      `packages:\n  - "packages/*"\nminimumReleaseAge: 0\nstoreDir: ${directory}/store\ncacheDir: ${directory}/cache\n`,
    );
    for (const { file, pkg } of manifests({ pin: PRERELEASE, peer: `>=${PRERELEASE} <20.0.0` })) {
      await writeFile(path.join(root, file), `${JSON.stringify({ name: path.dirname(file) === "." ? "root" : "core", ...pkg }, null, 2)}\n`);
    }
    await updatePnpmLockfile(root);
    const options = { root, registry: createNpmRegistry(root), updateLockfile: updatePnpmLockfile };

    await expect(prepareRelease(options)).resolves.toMatchObject({ version: "19.0.0", changed: true });
    await run("pnpm", ["install", "--frozen-lockfile", "--ignore-scripts"], { cwd: root });
    await expect(prepareRelease(options)).resolves.toMatchObject({ changed: false });
  });
});
