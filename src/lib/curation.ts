import "server-only";
import { fetchAsAdmin } from "@lib/admin-fetch";
import {
  CurationEdgesPageSchema,
  CurationEntriesPageSchema,
  CurationEntrySchema,
  CurationHistoryPageSchema,
  CurationListsSchema,
  CurationReviewItemsSchema,
  CurationRulesSchema,
  CurationStatusSchema,
  SourceDifferencesPageSchema,
  type CurationList,
  type CurationOrdering,
  type EdgeRelation,
  type SourceDifferenceFilter,
} from "@schemas/api/curation";

export const CURATION_PAGE_SIZE = 100;

export async function fetchCurationLists(): Promise<CurationList[]> {
  const response = await fetchAsAdmin("curation/lists/");
  if (!response.ok) throw new Error(`Failed to list curation lists: ${response.status}`);
  return CurationListsSchema.parse(await response.json());
}

/** Null when `page` is past the last page, e.g. after deleting every entry of the last page. */
export async function fetchCurationEntries(
  listName: string,
  { page, q, ordering }: { page: number; q: string; ordering: CurationOrdering },
) {
  const query = new URLSearchParams({ page: String(page), page_size: String(CURATION_PAGE_SIZE), ordering });
  if (q) query.set("q", q);
  const response = await fetchAsAdmin(`curation/${encodeURIComponent(listName)}/entries/?${query}`);
  return response.ok ? CurationEntriesPageSchema.parse(await response.json()) : null;
}

/** Null when the entry no longer exists. */
export async function fetchCurationEntry(listName: string, uuid: string) {
  const response = await fetchAsAdmin(`curation/${encodeURIComponent(listName)}/entries/${encodeURIComponent(uuid)}/`);
  return response.ok ? CurationEntrySchema.parse(await response.json()) : null;
}

/** Null when `page` is past the last page. */
export async function fetchCurationEdges({ page, q, relation }: { page: number; q: string; relation?: EdgeRelation }) {
  const query = new URLSearchParams({ page: String(page), page_size: String(CURATION_PAGE_SIZE) });
  if (q) query.set("q", q);
  if (relation) query.set("relation", relation);
  const response = await fetchAsAdmin(`curation/edges/?${query}`);
  return response.ok ? CurationEdgesPageSchema.parse(await response.json()) : null;
}

export async function fetchCurationRules(itemId: string) {
  const response = await fetchAsAdmin(`curation/rules/?${new URLSearchParams({ item_id: itemId })}`);
  if (!response.ok) throw new Error(`Failed to fetch curation rules of ${itemId}: ${response.status}`);
  return CurationRulesSchema.parse(await response.json());
}

export type CurationHistoryFilter = { list?: string; entry?: string; itemId?: string };

/** Null when `page` is past the last page. */
export async function fetchCurationHistory(
  { list, entry, itemId }: CurationHistoryFilter,
  { page, pageSize }: { page: number; pageSize: number },
) {
  const query = new URLSearchParams({ page: String(page), page_size: String(pageSize) });
  if (list) query.set("list", list);
  if (entry) query.set("entry", entry);
  if (itemId) query.set("item_id", itemId);
  const response = await fetchAsAdmin(`curation/history/?${query}`);
  return response.ok ? CurationHistoryPageSchema.parse(await response.json()) : null;
}

/** Null when `page` is past the last page, or when this Grow has no source differences route. */
export async function fetchSourceDifferences(
  { field, source }: SourceDifferenceFilter,
  { page, pageSize }: { page: number; pageSize: number },
) {
  const query = new URLSearchParams({ object_type: "place", page: String(page), page_size: String(pageSize) });
  if (field) query.set("field", field);
  if (source) query.set("source", source);
  const response = await fetchAsAdmin(`curation/source-differences/?${query}`);
  return response.ok ? SourceDifferencesPageSchema.parse(await response.json()) : null;
}

export async function fetchCurationStatus() {
  const response = await fetchAsAdmin("curation/status/");
  if (!response.ok) throw new Error(`Failed to fetch curation status: ${response.status}`);
  return CurationStatusSchema.parse(await response.json());
}

export async function fetchCurationReview() {
  const response = await fetchAsAdmin("curation/review/");
  if (!response.ok) throw new Error(`Failed to fetch curation review: ${response.status}`);
  return CurationReviewItemsSchema.parse(await response.json());
}
