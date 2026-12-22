# Map smoothness profiling

`scripts/perf-map.mts` replays fixed zooms and drags on the region map in the
installed Chrome, on the real GPU, and records frame intervals, long tasks and a
main-thread CPU profile. Run it by hand: CI has no GPU, and the script rejects a
software renderer.

```bash
mkdir -p .performance-artifacts
node scripts/perf-map.mts "https://grow-staging.themusictree.org/map?at=2.3,46,3" .performance-artifacts/map-01
```

The run fails on a page error, a failed tile request or a map that loaded no
tile. The output directory must not exist. It receives `summary.json`, `end.png` and
`main-thread.cpuprofile` (load it in the Chrome DevTools Performance panel).

## Reading the results

- `slowFrames` counts frames above 50 ms, the visible stutter.
- Steps ending in `cached` revisit tiles already fetched: compare them with the
  others to separate tile loading from the cost of drawing.
- `loadAverage` must stay well below `cpus`. A busy machine inflates every value.
- Compare several alternated runs of both revisions, not one run of each.
- To measure a local change, use a production build (`pnpm build`, then
  `scripts/serve-standalone.mjs`, see [search profiling](search-profiling.md)).
  Tiles still come from the tile CDN, so network time varies between runs.
