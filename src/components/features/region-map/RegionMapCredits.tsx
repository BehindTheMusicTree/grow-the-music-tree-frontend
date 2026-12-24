"use client";

import { useId, useState } from "react";
import { cn } from "@lib/utils";
import { PHONE_LANDSCAPE_QUERY, useMediaQuery } from "@hooks/useMediaQuery";
import type { RegionGeography } from "@schemas/api/region-map";

const OSM_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright";
const GEOBOUNDARIES_URL = "https://www.geoboundaries.org/";

function CreditLink({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (href === null) return <>{children}</>;
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="underline hover:text-black">
      {children}
    </a>
  );
}

// happy-dom has no popover API.
function showInTopLayer(element: HTMLElement | null) {
  element?.showPopover?.();
}

/** The map's geographic data credits: the required short credit stays visible, the rest opens on demand. */
export function RegionMapCredits({ geography }: { geography: RegionGeography }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  const wide = useMediaQuery("(min-width: 768px)");
  const phoneLandscape = useMediaQuery(PHONE_LANDSCAPE_QUERY);
  // No spot beside the detail panel stays clear of an extended player, so the opened credits go above it in the top layer.
  const topLayer = wide && !phoneLandscape;
  const { notice, databaseLicense, dataOffer, credits } = geography;
  // Same rule as the tileset attribution written by the pipelines.
  const shortCredits = [
    credits.some((credit) => credit.licenseUrl === OSM_COPYRIGHT_URL)
      ? { label: "© OpenStreetMap contributors", href: OSM_COPYRIGHT_URL }
      : null,
    credits.some((credit) => credit.credit.includes("geoBoundaries"))
      ? { label: "geoBoundaries", href: GEOBOUNDARIES_URL }
      : null,
  ].filter((credit) => credit !== null);

  return (
    <div
      className={cn(
        // On desktop, a row above the zoom controls, under the docked player (see Player) and right of the detail panel.
        "absolute bottom-[calc(0.75rem+var(--mobile-player-overlap,0px))] left-3 z-10 flex max-h-[calc(100%-1.5rem)] max-w-[calc(100%-theme(spacing.20))] flex-col items-start gap-1 text-caption text-gray-700 desktop-layout:bottom-[4.5rem] desktop-layout:left-auto desktop-layout:right-3 desktop-layout:items-end",
        "group-has-[[data-detail-panel][data-side=left]:not([data-collapsed=true])]:desktop-layout:max-w-[calc(100%-var(--layout-detail-panel-w)-theme(spacing.6))]",
        "group-has-[[data-detail-panel][data-sheet=true]:not([data-collapsed=true])]:max-md:bottom-[calc(var(--region-sheet-inset,0px)+0.75rem)]",
        "group-has-[[data-detail-panel][data-sheet=true]:not([data-collapsed=true])]:max-md:max-h-[calc(100%-var(--region-sheet-inset,0px)-1.5rem)]",
        "group-has-[[data-detail-panel][data-sheet-full=true]]:max-md:hidden",
        // The opened credits outrank the search bar they can grow under on a short screen.
        open && "z-30",
      )}
    >
      <div className="flex shrink-0 flex-wrap items-center gap-x-2 rounded bg-white/90 px-2 py-1 shadow">
        {shortCredits.map(({ label, href }) => (
          <CreditLink key={label} href={href}>
            {label}
          </CreditLink>
        ))}
        <button type="button" aria-expanded={open} aria-controls={open ? panelId : undefined} onClick={() => setOpen(!open)} className="font-semibold hover:text-black">
          Map data
        </button>
      </div>
      {open && (
        <div
          id={panelId}
          role="region"
          aria-label="Map data credits"
          {...(topLayer && { popover: "manual" })}
          ref={topLayer ? showInTopLayer : undefined}
          className={cn(
            "order-first flex max-h-[min(16rem,30dvh)] min-h-0 w-80 max-w-full flex-col gap-2 overflow-y-auto rounded bg-white p-3 text-caption text-gray-700 shadow",
            topLayer && "fixed inset-auto bottom-32 right-3 m-0 border-0",
          )}
        >
          <p>{notice}</p>
          {databaseLicense !== null && (
            <p>
              Database license: <CreditLink href={databaseLicense.url}>{databaseLicense.name}</CreditLink>
            </p>
          )}
          {dataOffer !== null && (
            <p>
              <CreditLink href={dataOffer.url}>Download the ODbL region data</CreditLink>
            </p>
          )}
          <ul className="flex flex-col gap-1">
            {credits.map(({ credit, license, licenseUrl, sourceUrl, citation }) => (
              <li key={JSON.stringify([credit, license, licenseUrl, sourceUrl, citation])}>
                <CreditLink href={sourceUrl}>{credit}</CreditLink> (<CreditLink href={licenseUrl}>{license}</CreditLink>)
                {citation !== null && <span className="block text-gray-500">{citation}</span>}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
