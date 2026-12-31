import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { gzipSync } from "node:zlib";
import { Compression, FetchSource, PMTiles, TileType, zxyToTileId, type Header, type Source } from "pmtiles";
import type { SnapshotRegion as FixtureRegion } from "@behindthemusictree/region-map/types";
import { RegionMapIndexSchema, type SnapshotRegion } from "../src/schemas/api/region-map.ts";

const MAX_ZOOM = 4;
const CDN = "https://tiles.themusictree.org";
const ORIGIN = "http://localhost:3001";
const FONT = "Noto Sans Regular";
const GLYPH_RANGES = ["0-255", "256-511", "7680-7935", "8192-8447"];
const FONT_REV = "028c18f713baecad011301ff7a69acc39bcc2ae7";
const FONT_LICENSE = `https://raw.githubusercontent.com/protomaps/basemaps-assets/${FONT_REV}/fonts/OFL.txt`;
const output = new URL("../apps/region-map-playground/public/", import.meta.url);
const command = "node scripts/region-map-fixture.mts .agent-tmp/staging-region-index.json";

function trimRegion({
  id, name, kind, isoCode, startYear, endYear, parents, drawingId, bbox, mainBbox, centroid, songCount, genreCount,
}: SnapshotRegion): FixtureRegion {
  return { id, name, kind, isoCode, startYear, endYear, parents, drawingId, bbox, mainBbox, centroid, songCount, genreCount };
}

function varints(values: number[]) {
  const bytes: number[] = [];
  for (let value of values) {
    while (value >= 128) {
      bytes.push((value % 128) + 128);
      value = Math.floor(value / 128);
    }
    bytes.push(value);
  }
  return Buffer.from(bytes);
}

const coordinates = Array.from({ length: MAX_ZOOM + 1 }, (_, z) =>
  Array.from({ length: 4 ** z }, (_, i) => {
    const width = 2 ** z;
    const x = i % width;
    const y = Math.floor(i / width);
    return { z, x, y, id: zxyToTileId(z, x, y) };
  }),
).flat().sort((a, b) => a.id - b.id);

async function collectTiles(source: PMTiles) {
  const samples = [];
  for (let i = 0; i < coordinates.length; i += 16) {
    samples.push(...await Promise.all(coordinates.slice(i, i + 16).map(async (coord) => {
      const tile = await source.getZxy(coord.z, coord.x, coord.y);
      return { ...coord, data: tile ? Buffer.from(tile.data) : undefined };
    })));
  }
  return samples;
}

type TileSample = Awaited<ReturnType<typeof collectTiles>>[number];

function buildArchive(samples: TileSample[], source: Header, metadata: unknown) {
  const tiles = samples.flatMap(({ id, data }) => data ? [{ id, compressed: gzipSync(data) }] : []);
  if (!tiles.length || tiles[0].id !== 0) throw new Error("Source archive has no world tile");
  const lengths = tiles.map(({ compressed }) => compressed.length);
  // PMTiles v3 stores column vectors: tile ID deltas, run lengths, byte lengths and offsets.
  // Offset 0 after the first entry means the next tile starts directly after the previous one.
  const root = gzipSync(varints([
    tiles.length,
    ...tiles.map(({ id }, i) => id - (i ? tiles[i - 1].id : 0)),
    ...tiles.map(() => 1),
    ...lengths,
    ...tiles.map((_, i) => i ? 0 : 1),
  ]));
  const header = Buffer.alloc(127);
  if (header.length + root.length > 16_384) throw new Error("Root directory exceeds the PMTiles v3 limit");
  const json = gzipSync(JSON.stringify(metadata));
  const metadataOffset = header.length + root.length;
  const tileOffset = metadataOffset + json.length;
  header.write("PMTiles");
  header[7] = 3;
  [header.length, root.length, metadataOffset, json.length, tileOffset, 0, tileOffset,
    lengths.reduce((sum, length) => sum + length, 0), tiles.length, tiles.length, tiles.length,
  ].forEach((value, i) => header.writeBigUInt64LE(BigInt(value), 8 + 8 * i));
  header.set([1, Compression.Gzip, Compression.Gzip, TileType.Mvt, 0, MAX_ZOOM], 96);
  [source.minLon, source.minLat, source.maxLon, source.maxLat].forEach((degrees, i) =>
    header.writeInt32LE(Math.round(degrees * 1e7), 102 + 4 * i));
  header[118] = Math.min(source.centerZoom, MAX_ZOOM);
  header.writeInt32LE(Math.round(source.centerLon * 1e7), 119);
  header.writeInt32LE(Math.round(source.centerLat * 1e7), 123);
  return Buffer.concat([header, root, json, ...tiles.map(({ compressed }) => compressed)]);
}

async function verifyArchive(bytes: Buffer, samples: TileSample[]) {
  const source: Source = {
    getKey: () => "region-map-fixture",
    async getBytes(offset, length) {
      return { data: Uint8Array.from(bytes.subarray(offset, offset + length)).buffer };
    },
  };
  const archive = new PMTiles(source);
  for (const { z, x, y, data } of samples) {
    const actual = await archive.getZxy(z, x, y);
    if (data ? !actual || !data.equals(Buffer.from(actual.data)) : actual !== undefined) {
      throw new Error(`Fixture tile ${z}/${x}/${y} differs from source`);
    }
  }
}

async function download(url: string) {
  const response = await fetch(url, { headers: { Origin: ORIGIN } });
  if (!response.ok) throw new Error(`GET ${url}: ${response.status}`);
  return Buffer.from(await response.arrayBuffer());
}

const indexPath = process.argv[2];
if (!indexPath || process.argv.length !== 3) throw new Error(`Usage: ${command}`);
const rawIndex = await readFile(indexPath);
const { regions, buildYear, minYear, maxYear, tileset: sourceTileset, geography } = RegionMapIndexSchema.parse(JSON.parse(rawIndex.toString()));
if (!geography?.databaseLicense || !geography.dataOffer) {
  throw new Error("Fixture requires a region index with geographic credits, database license and data offer");
}
const { databaseLicense, dataOffer } = geography;
const sourceUrl = `${CDN}/regions/${sourceTileset}.pmtiles`;
const source = new PMTiles(new FetchSource(sourceUrl, new Headers({ Origin: ORIGIN })));
const header = await source.getHeader();
if (header.tileType !== TileType.Mvt || header.minZoom !== 0 || header.maxZoom < MAX_ZOOM) {
  throw new Error(`Expected MVT tiles across z0–${MAX_ZOOM}: ${sourceUrl}`);
}
const samples = await collectTiles(source);
const archive = buildArchive(samples, header, await source.getMetadata());
await verifyArchive(archive, samples);
const hash = (bytes: Buffer) => createHash("sha256").update(bytes).digest("hex");
const tileset = hash(archive);
const fontPath = `fonts/${encodeURIComponent(FONT)}/`;
const [license, ...glyphs] = await Promise.all([
  download(FONT_LICENSE), ...GLYPH_RANGES.map((range) => download(`${CDN}/${fontPath}${range}.pbf`)),
]);

await mkdir(new URL("regions/", output), { recursive: true });
await mkdir(new URL(fontPath, output), { recursive: true });
await writeFile(new URL(`regions/${tileset}.pmtiles`, output), archive);
await writeFile(new URL("index.json", output), `${JSON.stringify({ tileset, buildYear, minYear, maxYear, regions: regions.map(trimRegion), geography })}\n`);
await writeFile(new URL("fonts/OFL.txt", output), license);
await Promise.all(GLYPH_RANGES.map((range, i) => writeFile(new URL(`${fontPath}${range}.pbf`, output), glyphs[i])));

const credits = geography.credits.map(({ credit, license, licenseUrl, sourceUrl, citation }) =>
  `- ${credit} — ${licenseUrl ? `[${license}](${licenseUrl})` : license}${sourceUrl ? ` · [Source](${sourceUrl})` : ""}${citation ? ` · ${citation}` : ""}`,
);
await writeFile(new URL("README.md", output), [
  "# Offline region map fixture", "",
  `Generated on ${new Date().toISOString().slice(0, 10)} (UTC) from staging tileset [\`${sourceTileset}\`](${sourceUrl}).`,
  `Source index SHA-256: \`${hash(rawIndex)}\`. Archive: \`regions/${tileset}.pmtiles\`.`, "",
  `Only world tiles at zooms 0–${MAX_ZOOM} and the ${GLYPH_RANGES.length} glyph ranges used by the world view are included.`,
  "Beyond that coverage, tiles and labels may be missing. The region index retains all regions but only rendering fields.",
  "It is a version 2 snapshot of the dated region graph, converted from the version 2 response by the generator.", "",
  "To refresh intentionally (from the repository root, with the local staging wrapper configured):", "",
  "```sh", "mkdir -p .agent-tmp",
  '~/git/infrastructure/scripts/grow-api-call.sh staging GET regions/map/ --output "$PWD/.agent-tmp/staging-region-index.json"',
  command, "```", "",
  "If the archive hash changes, remove the old archive from this directory. Review data and font credits when updating.", "",
  "## Attribution", "", geography.notice, "",
  `[${databaseLicense.name}](${databaseLicense.url}) · [Corresponding database offer](${dataOffer.url}) (version \`${dataOffer.version}\`).`, "",
  ...credits, "",
  `Map glyphs: ${FONT}, from [Protomaps basemaps assets](https://github.com/protomaps/basemaps-assets/tree/${FONT_REV}/fonts), [SIL Open Font License](fonts/OFL.txt).`, "",
].join("\n"));
process.stdout.write(`Wrote ${tileset}: ${samples.filter(({ data }) => data).length} tiles, ${regions.length} regions.\n`);
