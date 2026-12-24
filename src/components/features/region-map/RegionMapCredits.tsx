"use client";

import { useId, useState } from "react";
import { cn } from "@lib/utils";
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

/** The map's geographic data credits: the required short credit stays visible, the rest opens on demand. */
export function RegionMapCredits({ geography }: { geography: RegionGeography }) {
  const [open, setOpen] = useState(false);
  const panelId = useId();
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
        "absolute bottom-[calc(0.75rem+var(--mobile-player-overlap,0px))] left-3 z-10 flex max-w-[calc(100%-theme(spacing.20))] flex-col items-start gap-1 text-caption text-gray-700 transition-[left] duration-200 desktop-layout:bottom-16 motion-reduce:transition-none",
        // Same panel clearances as the zoom controls, mirrored to the left side.
        "group-has-[[data-detail-panel][data-side=left]:not([data-collapsed=true])]:md:left-[calc(var(--layout-detail-panel-w)+0.75rem)]",
        "group-has-[[data-detail-panel][data-sheet=true]:not([data-collapsed=true])]:max-md:bottom-[calc(var(--region-sheet-inset,0px)+0.75rem)]",
        "group-has-[[data-detail-panel][data-sheet-full=true]]:max-md:hidden",
      )}
    >
      <div className="flex flex-wrap items-center gap-x-2 rounded bg-white/90 px-2 py-1 shadow">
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
        <div id={panelId} role="region" aria-label="Map data credits" className="order-first flex max-h-[min(16rem,30dvh)] w-80 max-w-full flex-col gap-2 overflow-y-auto rounded bg-white p-3 shadow">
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
