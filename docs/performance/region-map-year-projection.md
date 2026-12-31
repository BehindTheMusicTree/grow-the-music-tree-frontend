# Region map: cost of a year change (#679)

The map reads the dated region graph once and derives each year locally: `projectRegionMap`
(`packages/region-map/src/projection.ts`, drawings included), then `depthColors`, `backdropColors` and `yearUpdates`
(`regionMapLayers.ts`). These timings exclude React, applying style updates to MapLibre, and rendering.

**The 16 ms target was missed in this run**: the measured work alone took 35–48 ms at p95. The year slider (#637)
should update the map on release unless measurements on the real graph show that continuous updates fit the budget.

## Procedure

1. Save the staging v1 index (`https://grow-api-staging.themusictree.org/v1/regions/map/`) as `.agent-tmp/v1.json`.
2. A script outside Git converts it to a v2 graph, and to the same graph with every non-area region split into three
   periods. Earlier periods use distinct drawing IDs to exercise the historical style expressions. The envelope
   comes from `src/schemas/api/region-map.v2.fixture.json`; each graph goes through `RegionMapIndexSchema`.
3. Bundle it with esbuild (`--bundle --platform=node --tsconfig=tsconfig.json`) and run it with Node.

First call is the preparation and the first projection of a parsed snapshot, over 20 snapshots. Year change is measured
over 300 changes after 30 warm-up ones, between 1712, 1713, 1799, 1800, 1899, 1900, 1950 and 2026.

## Results

Node 26.13.0, Intel i7-8557U (8 threads), 2026-12-27, one run with a 1-minute load average of 2.3 to 3.8.
Wall time in ms, median / p95.

| | 6,552 regions | 19,424 regions |
|---|---|---|
| first call | 61.3 / 120.8 | 98.2 / 145.5 |
| year change: projection and drawings | 25.9 / 31.1 | 32.5 / 42.0 |
| year change: colours | 3.1 / 4.3 | 3.8 / 5.0 |
| year change: style expressions | 0.2 / 0.3 | 1.1 / 1.8 |
| year change: combined | 29.3 / 34.6 | 37.3 / 48.4 |

Process CPU time per year change averages 39.8 ms and 48.2 ms, garbage collection threads included.

## Still to measure

On an idle machine and a production build, with the slider (#637):

- year change to the next map `idle`, at world scale and at zoom 5, 1712 ↔ 1713 and `buildYear`;
- first load of the converted graph against v1 on the base revision.

## Checksums (SHA-256)

| artifact | checksum |
|---|---|
| staging v1 index | `bef13623b19716676591f41691b8a76e4415cf486c66d05fbe72a50ce2a6777b` |
| conversion and benchmark script | `744f797263141e5d25cde435873bfa0ae844248f44bb56d1e36764e11af3a2bb` |

The index and script are kept by the author outside Git; the index changes as staging does.
