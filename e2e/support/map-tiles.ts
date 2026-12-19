import type { Page } from "@playwright/test";
import { Compression, TileType } from "pmtiles";

// A world tile with one empty MVT layer lets MapLibre fire `load` without external tile data.
const mvt = Buffer.from([0x1a, 0x0b, 0x0a, 0x04, 0x6c, 0x61, 0x6e, 0x64, 0x28, 0x80, 0x20, 0x78, 0x02]);
const header = Buffer.alloc(127);
header.write("PMTiles");
header[7] = 3;
const root = Buffer.from([1, 0, 1, mvt.length, 1]);
const metadata = Buffer.from('{"vector_layers":[{"id":"land","fields":{}}]}');
const metadataOffset = header.length + root.length;
const tileOffset = metadataOffset + metadata.length;
// PMTiles v3: section offsets and lengths, followed by tile counts.
[header.length, root.length, metadataOffset, metadata.length, tileOffset, 0, tileOffset, mvt.length, 1, 1, 1]
  .forEach((value, i) => header.writeBigUInt64LE(BigInt(value), 8 + 8 * i));
header[96] = 1;
header[97] = Compression.None;
header[98] = Compression.None;
header[99] = TileType.Mvt;
[-180, -85, 180, 85].forEach((degrees, i) => header.writeInt32LE(degrees * 1e7, 102 + 4 * i));
const archive = Buffer.concat([header, root, metadata, mvt]);

export async function installMapTiles(page: Page) {
  await page.route("**/regions/*.pmtiles", (route) => {
    const range = /^bytes=(\d+)-(\d+)$/.exec(route.request().headers().range ?? "");
    if (!range) return route.fulfill({ body: archive });
    const first = Number(range[1]);
    const last = Math.min(Number(range[2]), archive.length - 1);
    return route.fulfill({
      status: 206,
      headers: { "content-range": `bytes ${first}-${last}/${archive.length}` },
      body: archive.subarray(first, last + 1),
    });
  });
}
