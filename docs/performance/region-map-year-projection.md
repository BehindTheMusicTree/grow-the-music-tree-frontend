# Region map: cost of a year change (#679)

The map reads the dated region graph once and derives each year locally: `projectRegionMap`
(`src/lib/region-map-projection.ts`, drawings included), then `depthColors` and `backdropColors`
(`regionMapLayers.ts`).

**The 16 ms target is not met**: a year change takes about 70 ms at the median on the converted staging graph. The year
slider (#637) must therefore not project on every input event: it updates the map on release, unless the projection is
made faster first. The implementation has not been profiled.

## Procedure

1. Save the staging v1 index (`https://grow-api-staging.themusictree.org/v1/regions/map/`) as `.agent-tmp/v1.json`.
2. A script outside Git converts it to a v2 graph, and to the same graph with every non-area region split into three
   periods. The envelope comes from `src/schemas/api/region-map.v2.fixture.json`; each graph goes through
   `RegionMapIndexSchema`.
3. Bundle it with esbuild (`--bundle --platform=node --tsconfig=tsconfig.json`) and run it with Node.

First call is the preparation and the first projection of a parsed snapshot, over 20 snapshots. Year change is measured
over 300 changes after 30 warm-up ones, between 1712, 1713, 1799, 1800, 1899, 1900, 1950 and 2026.

## Results

Node 26.13.0, Intel i7-8557U (8 threads), 2026-12-27, one run with a 1-minute load average of 5.6 to 5.8 (not an idle
machine). Wall time in ms, median / p95.

| | 6,552 regions | 19,424 regions |
|---|---|---|
| first call | 143 / 279 | 218 / 305 |
| year change: projection and drawings | 66 / 78 | 74 / 87 |
| year change: colours | 6 / 8 | 8 / 12 |
| year change: total | 72 / 87 | 83 / 97 |

Process CPU time per year change averages 117 ms and 127 ms, garbage collection threads included.

## Still to measure

On an idle machine and a production build, with the slider (#637):

- year change to the next map `idle`, at world scale and at zoom 5, 1712 ↔ 1713 and `buildYear`;
- first load of the converted graph against v1 on the base revision.

## Checksums (SHA-256)

| artifact | checksum |
|---|---|
| staging v1 index | `bef13623b19716676591f41691b8a76e4415cf486c66d05fbe72a50ce2a6777b` |
| conversion and benchmark script | `bafa8282d2a37ebe6151d613117d83303f256dadee54b4307367449db651051c` |

The index and script are kept by the author outside Git; the index changes as staging does.
