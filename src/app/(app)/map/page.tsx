import { Suspense } from "react";
import { Page } from "@behindthemusictree/ui";
import RegionMapView from "@components/features/region-map/RegionMapView";
import { ViewSkeleton } from "@components/ui/ViewSkeleton";

export default function RegionMapPage() {
  return (
    <Page title="Music by region" layout="canvas" visuallyHiddenTitle data-page="map">
      <div className="h-full min-h-96 phone-landscape:min-h-0">
        <Suspense fallback={<ViewSkeleton label="Loading region map" className="rounded-lg max-md:rounded-none" />}>
          <RegionMapView />
        </Suspense>
      </div>
    </Page>
  );
}
