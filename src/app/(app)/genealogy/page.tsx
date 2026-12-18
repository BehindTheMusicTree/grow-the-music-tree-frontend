import { Suspense } from "react";
import { Page } from "@behindthemusictree/ui";
import GenealogyView from "@components/features/genealogy/GenealogyView";
import { ViewSkeleton } from "@components/ui/ViewSkeleton";

export default function GenealogyPage() {
  return (
    <Page title="Genealogy of music traditions" layout="canvas" visuallyHiddenTitle data-page="genealogy">
      {/* useSearchParams needs a Suspense boundary when the route is prerendered. */}
      <Suspense fallback={<ViewSkeleton label="Loading genealogy" className="rounded-lg" />}>
        <GenealogyView />
      </Suspense>
    </Page>
  );
}
