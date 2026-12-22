# Region map: cost of a year change (#679)

The map reads the dated region graph once and derives each year locally: `projectRegionMap`
(`src/lib/region-map-projection.ts`, drawings included), then `depthColors` and `backdropColors`
(`regionMapLayers.ts`).

**These figures do not show whether the target is met.** The machine was saturated (load average 160 to 270), which
inflates CPU time and makes wall time meaningless. Repeat on an idle machine.

## Procedure

1. Save the staging v1 index (`https://grow-api-staging.themusictree.org/v1/regions/map/`) as `.agent-tmp/v1.json`.
2. A script outside Git converts it to a v2 graph, and to the same graph with every non-area region split into three
   periods. The envelope comes from `src/schemas/api/region-map.v2.fixture.json`; the graph goes through
   `RegionMapIndexSchema`.
3. Run it with `node_modules/.bin/jiti`, with `JITI_ALIAS` mapping `@lib`, `@schemas` and `@components` to `src/`.

The figures were taken before the last drawing fixes of #679 (undrawn and shared levels in `region-map-drawings.ts`).

CPU time is `process.cpuUsage`, averaged over 300 year changes after 30 warm-up ones, consecutive years always
differing. "First call" is the preparation and the first projection of a parsed snapshot, averaged over 20. Each run
also compares depth, zones, parents and children with an unindexed reference in 1700, 1900 and 2026: no mismatch.

## Results

Node 26.13.0, Intel i7-8557U, average CPU time in ms.

| | 6,553 regions | 19,425 regions |
|---|---|---|
| first call | 194 | 189 |
| year change: projection | 40 | 79 |
| year change: colours | 5 | 10 |
| unindexed reference projection, same run | 44 | 43 |

- Colours cost 53 to 75 ms on the converted graph (35 to 64 ms on the split one) before `depthColors` stopped copying
  its list of peers at every region.
- Across two runs the projection stayed between 40 and 80 ms, about the cost of the unindexed reference. The indexed
  prototype of the plan was about four times faster than that reference (14 ms against 56 ms). The implementation has
  not been profiled.

## Still to measure at merge

On an idle machine and a production build:

- projection plus drawings plus colours: target p95 under 16 ms; if missed, the year slider (#637) must project once
  per animation frame, or on release;
- year change to the next map `idle`, at world scale and at zoom 5, 1712 ↔ 1713 and `buildYear`;
- first load of the converted graph against v1 on the base revision.

## Checksums (SHA-256)

| artifact | checksum |
|---|---|
| staging v1 index | `bef13623b19716676591f41691b8a76e4415cf486c66d05fbe72a50ce2a6777b` |
| benchmark script | `83e4b6e71c1de8d51d9f3a07b766a75671d873b17e04135d94c954e2dce0f688` |
| conversion script | `eb98e56690dec175f3ab850cb888adf26ba962559abc5d93184a91ed78ca75b5` |

The index and scripts are kept by the author outside Git; the index changes as staging does.
