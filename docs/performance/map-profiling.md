# Map smoothness profiling

`scripts/perf-map.mts` replays fixed zooms and drags on the region map in the
installed Chrome, on the real GPU, and records frame intervals, long tasks, tile
requests and a main-thread CPU profile. Run it by hand: CI has no GPU, and the
script rejects a software renderer. Prefer [a phone](#on-an-android-phone) for
timings, since a loaded machine distorts them.

```bash
mkdir -p .performance-artifacts
node scripts/perf-map.mts "https://grow-staging.themusictree.org/map?at=2.3,46,3" .performance-artifacts/map-01
```

The run fails on a page error, a failed tile request or a map that drew no
region. The output directory must not exist. It receives `summary.json`, `end.png` and
`main-thread.cpuprofile` (load it in the Chrome DevTools Performance panel).

## Reading the results

- `slowFrames` counts frames above 50 ms, the visible stutter, and `slowFrameMs` their total time.
- Steps ending in `cached` revisit tiles already fetched: compare them with the
  others to separate tile loading from the cost of drawing.
- `loadAverage` must stay well below `cpus`. A busy machine inflates every value.
- Compare several alternated runs of both revisions, not one run of each.
- To measure a local change, use a production build (`pnpm build`, then
  `scripts/serve-standalone.mjs`, see [search profiling](search-profiling.md)).
  Tiles still come from the tile CDN, so network time varies between runs.

## On an Android phone

The page renders on the phone and Chrome generates the pinches and drags there, so
the computer only serves files.

Prepare the phone: connect it alone by USB with USB debugging authorized, unlock
it, open Chrome in portrait and set the screen timeout to 10 minutes or more.
Serve the production build on a `localhost` port the tile CDN allows (3001, 3002,
3007 to 3009), then:

```bash
mkdir -p .performance-artifacts
node scripts/perf-map.mts --phone "http://localhost:3001/map?at=2.3,46,3" .performance-artifacts/phone-01
```

The script maps that port and Chrome's DevTools to the computer with `adb`, opens
one tab and removes both on exit, Ctrl-C included. It does not clear Chrome's data. Add
`--profile` for a CPU profile in separate runs, never mixed with timing runs,
since profiling slows the phone. The browser cache is disabled, so each run
fetches its tiles again.

- `tileRequests` and `tileBytes` tell whether a step loaded tiles. A `-cached`
  step with requests was not cached.
- The run fails when the phone is throttling (thermal status other than 0) before
  or after it. Compare `phoneHealth` between runs, and let the phone cool between them.
- The run also fails when the `idle` step is slow (p95 above 50 ms): discard it
  and run it again.
- Alternate the two builds, and keep at least 5 valid pairs.
- Results apply to that phone model. Tiles still cross the network.
