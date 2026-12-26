# Region fill colours on Android (#947)

MapLibre 6.15.0 includes the parsed fill colour expression in each tile bucket
that uses it. The staging index had 6,410 administrative region colours but
only 38 distinct values. Grouping IDs by colour reduces the number of parsed
expression outputs copied with each message. The tileset and rendered colours
are unchanged by design; the default colour is still the fallback.

## Production-build comparison

On a Redmi Note 9 Pro (Android 12, Chrome 159, Adreno 618), compare `develop`
`740dc6a1` on port 3001 and the same revision with grouped colours on port
3002, both backed by staging. Use the unmodified [map profiler](map-profiling.md)
with `--phone` and `/map?at=2.3,46,3`. Alternate the order between pairs;
no CPU profiling. Raw captures are local under `.agent-tmp/map-captures/`,
with [summary checksums](region-fill-colours-sha256.txt) for verification.

| Pair | `pinch-in` slow-frame time (ms) | `pinch-in` long-task time (ms) | `pinch-in` tile requests | Whole run slow-frame time (ms) |
| --- | ---: | ---: | ---: | ---: |
| 1 | 718 → 250 | 314 → 0 | 4 → 4 | 2155 → 1053 |
| 2 | 1036 → 301 | 651 → 0 | 8 → 4 | 1755 → 1086 |
| 3 | 668 → 67 | 323 → 0 | 4 → 4 | 1938 → 653 |
| 4 | 534 → 317 | 321 → 0 | 4 → 4 | 1688 → 1086 |
| 5 | 534 → 251 | 301 → 0 | 4 → 4 | 1771 → 936 |
| Median | 668 → 251 | 321 → 0 | 4 → 4 | 1771 → 1053 |

All five pairs improved, including all four with matching `pinch-in` tile
request counts. The phone reported no thermal throttling. Results are limited
to one phone and one route; the CDN and tiles seen by each gesture can vary,
and `pinch-in-cached` sometimes fetched tiles. Host load was high, though the
phone handled rendering and gestures. The earlier instrumented prototype in
[#947](https://github.com/BehindTheMusicTree/grow-the-music-tree-frontend/issues/947#issuecomment-8033234959)
measured worker-message copy time separately and used a constant backdrop
colour; that special case isn't in the final change.
