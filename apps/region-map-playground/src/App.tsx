import { useMemo, useState } from "react";
import RegionMapCanvas, { type Camera, type MapRegion } from "@behindthemusictree/region-map";

/** The fixture written by `scripts/region-map-fixture.mts`. */
export type FixtureIndex = {
  tileset: string;
  worldChildIds: string[];
  regions: MapRegion[];
  geography: {
    notice: string;
    databaseLicense: { name: string; url: string };
    dataOffer: { url: string } | null;
    credits: { credit: string; license: string; licenseUrl: string | null }[];
  };
};

export function App({ index }: { index: FixtureIndex }) {
  const regions = useMemo(() => new Map(index.regions.map((region) => [region.id, region])), [index]);
  const [selected, setSelected] = useState<MapRegion | null>(null);
  const [camera, setCamera] = useState<Camera | null>(null);
  const [nightMode, setNightMode] = useState(false);
  const [drawn, setDrawn] = useState(false);
  const { notice, databaseLicense, dataOffer, credits } = index.geography;
  const osmCopyrightUrl = "https://www.openstreetmap.org/copyright";
  const hasOsmCredit = credits.some(({ licenseUrl }) => licenseUrl === osmCopyrightUrl);

  return (
    <main className="flex h-dvh flex-col gap-2 p-2" data-drawn={drawn || undefined}>
      <header className="flex flex-wrap items-center gap-4 text-body">
        <label className="flex items-center gap-1">
          <input type="checkbox" checked={nightMode} onChange={(event) => setNightMode(event.target.checked)} />
          Night mode
        </label>
        <output aria-label="Selected region">{selected?.name ?? "No region selected"}</output>
        {camera && <output aria-label="Camera">{`${camera.lng.toFixed(2)}, ${camera.lat.toFixed(2)}, zoom ${camera.zoom.toFixed(1)}`}</output>}
      </header>
      <div className="min-h-0 flex-1">
        <RegionMapCanvas
          tilesBaseUrl={window.location.origin}
          nightMode={nightMode}
          tileset={index.tileset}
          regions={regions}
          rootIds={index.worldChildIds}
          selectedId={selected?.id ?? null}
          zoneId={selected?.kind === "zone" ? selected.id : null}
          initialCamera={camera}
          homeCenter={null}
          focus={null}
          highlightIds={[]}
          onRegionClick={setSelected}
          onClearSelection={() => setSelected(null)}
          onCameraChange={setCamera}
          onDrawn={() => setDrawn(true)}
          onWebglFailed={() => setDrawn(false)}
        />
      </div>
      {hasOsmCredit && (
        <p className="text-caption">
          <a href={osmCopyrightUrl} className="underline">© OpenStreetMap contributors</a>
        </p>
      )}
      <details className="max-h-48 overflow-y-auto text-body">
        <summary>Geographic data credits</summary>
        <p>{notice}</p>
        <p className="flex flex-wrap gap-4">
          <a href={databaseLicense.url} className="underline">{databaseLicense.name}</a>
          {dataOffer && <a href={dataOffer.url} className="underline">Download the ODbL region data</a>}
        </p>
        <ul>
          {credits.map(({ credit, license }) => (
            <li key={`${credit} ${license}`}>{`${credit} (${license})`}</li>
          ))}
        </ul>
      </details>
    </main>
  );
}
