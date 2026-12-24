"use client";

import { useEffect, useState } from "react";
import { cn } from "@lib/utils";
import { PHONE_LANDSCAPE_QUERY, useMediaQuery } from "@hooks/useMediaQuery";
import type { RegionGeography } from "@schemas/api/region-map";

const OSM_COPYRIGHT_URL = "https://www.openstreetmap.org/copyright";
const GEOBOUNDARIES_URL = "https://www.geoboundaries.org/";
// The OSMF attribution guidelines let the credit collapse after five seconds.
const LABEL_DURATION_MS = 5_000;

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

/**
 * The short credit shown when the map opens; About keeps every source afterwards.
 * It expires a while after the map is first drawn, but never under the pointer or the focus.
 */
export function RegionMapCreditLabel({ geography, drawn }: { geography: RegionGeography; drawn: boolean }) {
  const [expired, setExpired] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const wide = useMediaQuery("(min-width: 768px)");
  const phoneLandscape = useMediaQuery(PHONE_LANDSCAPE_QUERY);
  // A docked player already open covers the corner, so the label goes above it in the top layer.
  const topLayer = wide && !phoneLandscape;

  useEffect(() => {
    if (!drawn) return;
    const timer = setTimeout(() => setExpired(true), LABEL_DURATION_MS);
    return () => clearTimeout(timer);
  }, [drawn]);

  // Same rule as the tileset attribution written by the pipelines.
  const shortCredits = [
    geography.credits.some((credit) => credit.licenseUrl === OSM_COPYRIGHT_URL)
      ? { label: "© OpenStreetMap contributors", href: OSM_COPYRIGHT_URL }
      : null,
    geography.credits.some((credit) => credit.credit.includes("geoBoundaries"))
      ? { label: "geoBoundaries", href: GEOBOUNDARIES_URL }
      : null,
  ].filter((credit) => credit !== null);
  if (shortCredits.length === 0 || (expired && !hovered && !focused)) return null;

  return (
    <div
      {...(topLayer && { popover: "manual" })}
      ref={topLayer ? showInTopLayer : undefined}
      onPointerEnter={() => setHovered(true)}
      onPointerLeave={() => setHovered(false)}
      onFocus={() => setFocused(true)}
      onBlur={(event) => {
        if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
      }}
      className={cn(
        "absolute bottom-[calc(0.75rem+var(--mobile-player-overlap,0px))] left-3 z-10 flex max-w-[calc(100%-theme(spacing.20))] flex-wrap items-center gap-x-2 rounded bg-white/90 px-2 py-1 text-caption text-gray-700 shadow desktop-layout:bottom-[4.5rem] desktop-layout:left-auto desktop-layout:right-3 desktop-layout:justify-end",
        topLayer && "fixed inset-auto m-0 border-0",
        "group-has-[[data-detail-panel][data-side=left]:not([data-collapsed=true])]:desktop-layout:max-w-[calc(100%-var(--layout-detail-panel-w)-theme(spacing.6))]",
        "group-has-[[data-detail-panel][data-sheet=true]:not([data-collapsed=true])]:max-md:bottom-[calc(var(--region-sheet-inset,0px)+0.75rem)]",
        "group-has-[[data-detail-panel][data-sheet-full=true]]:max-md:hidden",
      )}
    >
      {shortCredits.map(({ label, href }) => (
        <CreditLink key={label} href={href}>
          {label}
        </CreditLink>
      ))}
    </div>
  );
}

/** Every geographic source of the map, with its licenses and the ODbL data download, as an About section. */
export function RegionMapSources({ geography }: { geography: RegionGeography }) {
  const { notice, databaseLicense, dataOffer, credits } = geography;
  return (
    <section className="flex flex-col gap-3 text-body leading-relaxed text-gray-600">
      <h2 className="text-heading text-gray-900">Map data</h2>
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
          <li key={JSON.stringify([credit, license, licenseUrl, sourceUrl, citation])} className="break-words">
            <CreditLink href={sourceUrl}>{credit}</CreditLink> (<CreditLink href={licenseUrl}>{license}</CreditLink>)
            {citation !== null && <span className="block text-caption text-gray-500">{citation}</span>}
          </li>
        ))}
      </ul>
    </section>
  );
}
