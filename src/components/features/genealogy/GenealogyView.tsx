"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useGenreByWikidataId } from "@behindthemusictree/grow-core/genre-tree";
import { DetailPanelSearchLayout, measureOpenPanelInset } from "@behindthemusictree/ui";
import { useGenealogy } from "@hooks/useGenealogy";
import { TRADITION_PARAM, readQueryParam } from "@lib/entityParams";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { ViewSkeleton } from "@components/ui/ViewSkeleton";
import { InlineError } from "@behindthemusictree/grow-ui/feedback";
import GenealogySearch from "./GenealogySearch";
import TraditionDetailPanel from "./TraditionDetailPanel";

const GenealogyChart = dynamic(() => import("./GenealogyChart"), {
  ssr: false,
  loading: () => <ViewSkeleton label="Loading genealogy" className="rounded-lg" />,
});

export default function GenealogyView() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { data, isPending, isError, refetch } = useGenealogy();
  const [openingQid, setOpeningQid] = useState<string | null>(null);
  const lookup = useGenreByWikidataId(openingQid, "reference", getGrowBackendBaseUrl);

  const requestedId = readQueryParam(searchParams, TRADITION_PARAM);
  const selected = useMemo(
    () => data?.traditions.find((tradition) => tradition.wikidataId === requestedId) ?? null,
    [data, requestedId],
  );

  const setSelectedId = useCallback(
    (id: string | null, method: "push" | "replace" = "push") => {
      const params = new URLSearchParams(searchParams.toString());
      if (id === null) params.delete(TRADITION_PARAM);
      else params.set(TRADITION_PARAM, id);
      const query = params.toString();
      router[method](query ? `${pathname}?${query}` : pathname, { scroll: false });
    },
    [pathname, searchParams, router],
  );

  useEffect(() => {
    if (data && requestedId !== null && !selected) setSelectedId(null, "replace");
  }, [data, requestedId, selected, setSelectedId]);

  const [collapsed, setCollapsed] = useState(false);
  const selectedWikidataId = selected?.wikidataId ?? null;
  const [focus, setFocus] = useState<{ id: string; seq: number } | null>(null);
  useEffect(() => {
    setCollapsed(false);
    // A pick made while the chart loads is still pending; leaving it, by any route, must not move the chart later.
    setFocus((current) => (current?.id === selectedWikidataId ? current : null));
  }, [selectedWikidataId]);
  const [expandedWikidataId, setExpandedWikidataId] = useState<string | null>(null);

  const lookedUp = lookup.data;
  const lookupFailed = lookup.isError;
  const lookupFetching = lookup.isFetching;
  useEffect(() => {
    // A Retry keeps the error from the last attempt until its own request settles.
    if (openingQid === null || lookupFetching || (lookedUp === undefined && !lookupFailed)) return;
    // Disarm on failure so the next selection can open; Retry re-arms this one unless another has started.
    if (lookupFailed) {
      setOpeningQid(null);
      toast.error("Could not look up this tradition", {
        action: { label: "Retry", onClick: () => setOpeningQid((current) => current ?? openingQid) },
      });
      return;
    }
    setOpeningQid(null);
    if (lookedUp) router.push(`/?zoom=${lookedUp.uuid}`);
    else toast.error("This tradition is not in the genre tree yet");
  }, [openingQid, lookedUp, lookupFailed, lookupFetching, router]);

  const openInTree = (wikidataId: string) => {
    if (openingQid === null) setOpeningQid(wikidataId);
  };

  const rootRef = useRef<HTMLDivElement>(null);
  const seqRef = useRef(0);
  const getInset = useCallback(
    () => measureOpenPanelInset(rootRef.current?.querySelector<HTMLElement>("[data-detail-panel]") ?? null),
    [],
  );
  const pick = useCallback(
    (id: string) => {
      setCollapsed(false);
      setFocus({ id, seq: ++seqRef.current });
      if (id !== selectedWikidataId) setSelectedId(id);
    },
    [selectedWikidataId, setSelectedId],
  );

  if (isPending) return <ViewSkeleton label="Loading genealogy" className="rounded-lg" />;
  if (isError) return <InlineError message="Could not load the genealogy." onRetry={() => void refetch()} />;
  if (data === null) return <p className="text-gray-700">The genealogy has not been computed yet.</p>;
  return (
    // The top padding keeps the chart's region and column headers clear of the floating search field.
    <DetailPanelSearchLayout
      ref={rootRef}
      className="relative h-full w-full bg-white pt-[calc(max(var(--layout-search-inset),env(safe-area-inset-top))+var(--layout-search-h)+0.5rem)] max-md:[&_[data-detail-panel][data-sheet-full=true]]:z-30 [[data-sheet-viewport]_&]:[&_[data-detail-panel][data-sheet-full=true]]:z-30"
    >
      <GenealogyChart data={data} selectedId={selectedWikidataId} onSelect={setSelectedId} focus={focus} getInset={getInset} />
      <GenealogySearch
        data={data}
        selected={selected}
        onPick={pick}
        onClosePanel={() => setSelectedId(null)}
        className="absolute left-[var(--layout-search-inset)] right-[var(--layout-search-inset)] top-[max(var(--layout-search-inset),env(safe-area-inset-top))] z-20 sm:right-auto sm:w-[var(--layout-search-w)] sm:max-md:max-w-sm"
      />
      {selected && (
        <TraditionDetailPanel
          data={data}
          tradition={selected}
          collapsed={collapsed}
          onCollapsedChange={setCollapsed}
          expanded={expandedWikidataId === selectedWikidataId}
          onExpandedChange={(on) => setExpandedWikidataId(on ? selectedWikidataId : null)}
          onSelect={setSelectedId}
          onClose={() => setSelectedId(null)}
          onOpenInTree={openInTree}
        />
      )}
    </DetailPanelSearchLayout>
  );
}
