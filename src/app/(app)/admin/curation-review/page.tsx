import { redirect } from "next/navigation";
import { Page } from "@behindthemusictree/ui";
import CurationReviewList from "@components/features/curation-review/CurationReviewList";
import { auth } from "@lib/auth";
import { fetchCurationReview } from "@lib/curation";

export default async function CurationReviewPage() {
  const session = await auth();
  if (!session || session.error) redirect("/admin");

  const items = await fetchCurationReview();

  return (
    <Page title="Curation review" data-page="admin-curation-review">
      <div className="flex flex-col gap-4 p-4">
        <p>
          Curated items whose Wikidata QID the pipeline could not remap automatically. Fix them
          in the curation.
        </p>
        {items.length === 0 ? <p>Nothing to review</p> : <CurationReviewList items={items} />}
      </div>
    </Page>
  );
}
