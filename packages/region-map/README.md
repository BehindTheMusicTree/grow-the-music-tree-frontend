# Region map

`@behindthemusictree/region-map` is a private React workspace package. It renders a MapLibre globe from a projected region graph and PMTiles vector tiles. The host owns fetching and validating the index, selection, the URL, credits, and night mode.

- `@behindthemusictree/region-map`: the default `RegionMapCanvas` export and its types. Import it lazily if the initial bundle should exclude MapLibre. It imports MapLibre's CSS and resolves its own worker, so the host needs a bundler that handles CSS and `new URL(..., import.meta.url)`.
- `@behindthemusictree/region-map/types`: the dated region graph (`RegionMapSnapshot`) and the regions of one year.
- `@behindthemusictree/region-map/projection`: `projectRegionMap`, which derives the map of one year passed to the canvas.
- `@behindthemusictree/region-map/drawings`: which tile drawings show which region in one year.
- `@behindthemusictree/region-map/layers`: style and region helpers without the MapLibre runtime.
- `@behindthemusictree/region-map/use-hover-tooltip`: the hover tooltip hook shared with the genealogy chart.

Provide a `tilesBaseUrl` without a trailing slash. The package requests `/regions/<tileset>.pmtiles` via HTTP range requests and `/fonts/{fontstack}/{range}.pbf` under that URL. Cross-origin hosts must allow those requests. Set `nightMode` to control the globe lighting.

The host supplies a sized container, includes `packages/region-map/src` and the UI package in its Tailwind content paths, and loads the brand theme. In the app, the controls and camera respect an open `[data-detail-panel]` and its layout variables. No panel is required.

Run `pnpm --filter region-map-playground dev` from the workspace for a standalone example with local data.
