"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import dynamic from "next/dynamic";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { useGenreByWikidataId } from "@behindthemusictree/grow-core/genre-tree";
import { useGenealogy } from "@hooks/useGenealogy";
import { TRADITION_PARAM, readQueryParam } from "@lib/entityParams";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import { ViewSkeleton } from "@components/ui/ViewSkeleton";
import { InlineError } from "@behindthemusictree/grow-ui/feedback";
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
  useEffect(() => {
    setCollapsed(false);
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

  if (isPending) return <ViewSkeleton label="Loading genealogy" className="rounded-lg" />;
  if (isError) return <InlineError message="Could not load the genealogy." onRetry={() => void refetch()} />;
  if (data === null) return <p className="text-gray-700">The genealogy has not been computed yet.</p>;
  return (
    <div className="relative h-full w-full">
      <GenealogyChart data={data} selectedId={selected?.wikidataId ?? null} onSelect={setSelectedId} />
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
    </div>
  );
}
