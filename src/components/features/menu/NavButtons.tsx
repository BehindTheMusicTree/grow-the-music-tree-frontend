"use client";

import Image from "next/image";
import Link from "next/link";
import { Suspense, type ReactNode } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { Info } from "lucide-react";
import { useNightMode } from "@contexts/NightModeProvider";
import { useViewState } from "@contexts/ViewStateProvider";
import logo from "@behindthemusictree/brand/marks/grow-the-music-tree/grow-the-music-tree-mark-circled.png";
import mapMark from "@behindthemusictree/brand/favicons/the-music-map/icon-192.png";
import { APP_NAME } from "@lib/constants/app";
import { ABOUT_HREF, ABOUT_PAGE_PATHS, REGION_MAP_HREF } from "@lib/constants/routes";
import { ABOUT_PARAM } from "@lib/entityParams";
import { viewSwitchHref } from "@lib/searchHrefs";
import { cn } from "@lib/utils";

const navItemClassName =
  "flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-caption text-gray-300 transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-blue-400 mobile-layout:data-[active=true]:bg-white/10 mobile-layout:data-[active=true]:text-white desktop-layout:h-[var(--layout-header-h)] desktop-layout:w-[var(--layout-header-h)] desktop-layout:flex-none desktop-layout:gap-0 desktop-layout:rounded-full desktop-layout:bg-black/70 desktop-layout:text-gray-100 desktop-layout:shadow-lg desktop-layout:backdrop-blur";
const navIconClassName = "h-6 w-6 shrink-0 desktop-layout:h-full desktop-layout:w-full";

function MapMark({ active, nightMode }: { active: boolean; nightMode: boolean }) {
  const mark = (
    <Image
      src={mapMark}
      alt=""
      width={48}
      height={48}
      className={cn("h-full w-full object-contain", !active && "brightness-0 invert")}
    />
  );

  return (
    <span className={cn(navIconClassName, "relative block")} aria-hidden>
      {mark}
      {nightMode && (
        <span
          className="absolute inset-0 brightness-50 [clip-path:polygon(71.7%_0,100%_0,100%_100%,28.3%_100%)]"
          data-testid="map-mark-night-shade"
        >
          {mark}
        </span>
      )}
    </span>
  );
}

function aboutOpenHref(pathname: string, query: string): string {
  if (!ABOUT_PAGE_PATHS.includes(pathname)) return ABOUT_HREF;
  return `${pathname}?${query ? `${query}&` : ""}${ABOUT_PARAM}`;
}

function AboutLink({ href, isOpen }: { href: string; isOpen: boolean }) {
  return (
    <Link
      href={href}
      prefetch={false}
      className={cn(navItemClassName, "desktop-layout:h-[calc(var(--layout-header-h)*0.8)] desktop-layout:w-[calc(var(--layout-header-h)*0.8)] desktop-layout:aria-pressed:bg-white desktop-layout:aria-pressed:text-black desktop-layout:aria-pressed:hover:text-black")}
      aria-label="About"
      aria-pressed={isOpen}
      data-active={isOpen}
    >
      <Info className={navIconClassName} viewBox="1 1 22 22" aria-hidden />
      <span className="desktop-layout:hidden">About</span>
    </Link>
  );
}

function AboutButton() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const isOpen = searchParams.has(ABOUT_PARAM);
  const closedParams = new URLSearchParams(searchParams.toString());
  closedParams.delete(ABOUT_PARAM);
  const closedQuery = closedParams.toString();
  const closedHref = closedQuery ? `${pathname}?${closedQuery}` : pathname;
  const openHref = aboutOpenHref(pathname, closedQuery);

  return <AboutLink href={isOpen ? closedHref : openHref} isOpen={isOpen} />;
}

// Before the URL is readable, the open state is unknown, so About renders closed like the other tabs.
function AboutButtonFallback() {
  const pathname = usePathname();
  return <AboutLink href={aboutOpenHref(pathname, "")} isOpen={false} />;
}

function ViewLink({ target, isCurrent, label, children }: { target: "/" | typeof REGION_MAP_HREF; isCurrent: boolean; label: string; children: ReactNode }) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { framing, mapSnapshot } = useViewState();
  const carriesGenre = pathname === "/" || pathname === REGION_MAP_HREF;
  // Only the way back from the map restores the tree's camera and zoom, and only the way to the map restores its camera;
  // the same-page tabs keep their URL.
  const restoresFraming = pathname === REGION_MAP_HREF && target === "/";
  const restoresMapCamera = pathname === "/" && target === REGION_MAP_HREF;
  const remembered = restoresFraming ? { tree: framing } : restoresMapCamera ? { map: mapSnapshot } : undefined;
  const href = carriesGenre ? viewSwitchHref(target, searchParams, remembered) : target;

  return (
    <Link href={href} prefetch={false} className={navItemClassName} aria-label={label} aria-current={isCurrent ? "page" : undefined} data-active={isCurrent && !searchParams.has(ABOUT_PARAM)}>
      {children}
    </Link>
  );
}

function ViewLinkFallback({ target, isCurrent, label, children }: { target: "/" | typeof REGION_MAP_HREF; isCurrent: boolean; label: string; children: ReactNode }) {
  return (
    <Link href={target} prefetch={false} className={navItemClassName} aria-label={label} aria-current={isCurrent ? "page" : undefined} data-active={isCurrent}>
      {children}
    </Link>
  );
}

function SwitchLink(props: { target: "/" | typeof REGION_MAP_HREF; isCurrent: boolean; label: string; children: ReactNode }) {
  return (
    <Suspense fallback={<ViewLinkFallback {...props} />}>
      <ViewLink {...props} />
    </Suspense>
  );
}

function Navigation({ aboutOpen = false }: { aboutOpen?: boolean }) {
  const pathname = usePathname();
  const isHome = pathname === "/";
  const isRegionMap = pathname === REGION_MAP_HREF;
  const { nightMode, toggleNightMode } = useNightMode();

  return (
    <nav
      aria-label="Main navigation"
      className={cn(
        "phone-landscape:!right-1/2 fixed inset-x-0 bottom-0 z-50 flex h-[calc(var(--mobile-nav-h)+env(safe-area-inset-bottom))] flex-row items-start border-t border-white/10 bg-zinc-950 pb-[env(safe-area-inset-bottom)] desktop-layout:absolute desktop-layout:inset-x-auto desktop-layout:bottom-3 desktop-layout:left-1 desktop-layout:h-auto desktop-layout:items-center desktop-layout:gap-2 desktop-layout:p-1 desktop-layout:rounded-full desktop-layout:border-0 desktop-layout:bg-black desktop-layout:transition-[left] desktop-layout:duration-200 motion-reduce:transition-none desktop-layout:[@media(pointer:coarse)]:h-[calc(var(--layout-touch-target)+0.5rem)]",
        // Sits right of an open left detail panel; mobile navigation stays below the page.
        "group-has-[[data-detail-panel][data-side=left]:not([data-collapsed=true])]:desktop-layout:left-[calc(var(--layout-detail-panel-w)+0.25rem)]",
      )}
    >
      <SwitchLink target="/" isCurrent={isHome} label={`${APP_NAME} home`}>
        <Image src={logo} alt="" width={48} height={48} className={cn(navIconClassName, "object-contain", !isHome && "brightness-0 invert")} aria-hidden priority />
        <span className="desktop-layout:hidden">Tree</span>
      </SwitchLink>
      {isRegionMap ? (
        <button
          type="button"
          className={navItemClassName}
          aria-label="Region map"
          aria-current="page"
          data-active={!aboutOpen}
          aria-pressed={nightMode}
          title={nightMode ? "Disable night mode" : "Enable night mode"}
          onClick={toggleNightMode}
        >
          <MapMark active={isRegionMap} nightMode={nightMode} />
          <span className="desktop-layout:hidden">Map</span>
        </button>
      ) : (
        <SwitchLink target={REGION_MAP_HREF} isCurrent={false} label="Region map">
          <MapMark active={isRegionMap} nightMode={nightMode} />
          <span className="desktop-layout:hidden">Map</span>
        </SwitchLink>
      )}
      <Suspense fallback={<AboutButtonFallback />}>
        <AboutButton />
      </Suspense>
    </nav>
  );
}

function NavigationWithSearchParams() {
  const searchParams = useSearchParams();
  return <Navigation aboutOpen={searchParams.has(ABOUT_PARAM)} />;
}

export default function NavButtons() {
  return (
    <Suspense fallback={<Navigation />}>
      <NavigationWithSearchParams />
    </Suspense>
  );
}
