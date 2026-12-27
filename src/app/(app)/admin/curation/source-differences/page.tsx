import { notFound, redirect } from "next/navigation";
import { Page } from "@behindthemusictree/ui";
import SourceDifferences from "@components/features/curation/SourceDifferences";
import { auth } from "@lib/auth";
import { fetchSourceDifferences } from "@lib/curation";
import { isSourceDifferenceField, SOURCE_NAME_PATTERN } from "@schemas/api/curation";

const PAGE_SIZE = 50;

type SearchParams = { field?: string; source?: string; page?: string };
type Props = { searchParams: Promise<SearchParams> };

export default async function SourceDifferencesPage({ searchParams }: Props) {
  const session = await auth();
  if (!session || session.error) redirect("/admin");

  const { field, source, page: pageParam } = await searchParams;
  if (field !== undefined && !isSourceDifferenceField(field)) notFound();
  if (source !== undefined && !SOURCE_NAME_PATTERN.test(source)) notFound();
  const page = pageParam && /^[1-9]\d{0,5}$/.test(pageParam) ? Number(pageParam) : 1;

  const differences = await fetchSourceDifferences({ field, source }, { page, pageSize: PAGE_SIZE });
  if (!differences) {
    // Page 1 always exists: a 404 there means this Grow has no such route, and redirecting would loop.
    if (page === 1) throw new Error("Failed to fetch source differences: 404");
    const query = new URLSearchParams();
    if (field) query.set("field", field);
    if (source) query.set("source", source);
    const search = query.toString();
    redirect(`/admin/curation/source-differences${search ? `?${search}` : ""}`);
  }

  return (
    <Page title="Source differences" data-page="admin-curation-source-differences">
      <div className="flex flex-col gap-4 p-4">
        <p className="text-body">
          Differences between the sources and the place registry, as of the last pipeline report.
        </p>
        <SourceDifferences differences={differences} field={field} source={source} />
      </div>
    </Page>
  );
}
