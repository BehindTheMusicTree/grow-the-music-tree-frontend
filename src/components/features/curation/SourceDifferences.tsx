"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import {
  Pagination,
  Select,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@behindthemusictree/ui";
import {
  isSourceDifferenceField,
  SOURCE_DIFFERENCE_FIELDS,
  type SourceDifference,
  type SourceDifferenceFilter,
  type SourceDifferencesPage,
} from "@schemas/api/curation";

/** The names the pipeline reports today: the API does not list them. */
const KNOWN_SOURCES = [
  "cliopatria",
  "curation",
  "genre_anchor",
  "glottolog",
  "instance_qualifier",
  "natural_earth",
  "period",
  "succession",
  "wikidata",
];

/** Fields whose values name places or genres. */
const ENTITY_FIELDS = ["parents", "id", "existence"];

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Paris",
});

function EntityId({ id }: { id: string }) {
  const qid = /^(Q\d+)(@\d+)?$/.exec(id)?.[1];
  if (!qid) return <span className="font-mono">{id}</span>;
  return (
    <a href={`https://www.wikidata.org/wiki/${qid}`} target="_blank" rel="noreferrer" className="font-mono underline">
      {id}
    </a>
  );
}

function Value({ field, value, label }: { field: string; value: string | null; label?: string | null }) {
  if (value === null) return field === "start_year" || field === "end_year" ? "Open" : "—";
  return (
    <div className="flex flex-col">
      {label && <span>{label}</span>}
      {ENTITY_FIELDS.includes(field) && /^Q\d+(@\d+)?$/.test(value) ? <EntityId id={value} /> : <span>{value}</span>}
    </div>
  );
}

function Row({ difference }: { difference: SourceDifference }) {
  const { field, objectId, objectLabel, objectKind, valueLabel } = difference;
  // For `existence`, `valueLabel` names the genre of the source value, not of the suggested one.
  const existence = field === "existence";
  return (
    <TableRow>
      <TableCell>
        <div className="flex flex-col">
          {objectLabel && <span className="font-medium">{objectLabel}</span>}
          <EntityId id={objectId} />
          {objectKind && <span className="text-caption text-gray-500">{objectKind}</span>}
        </div>
      </TableCell>
      <TableCell>{isSourceDifferenceField(field) ? SOURCE_DIFFERENCE_FIELDS[field] : field}</TableCell>
      <TableCell>{difference.source}</TableCell>
      <TableCell>
        <Value field={field} value={difference.sourceValue} label={existence ? valueLabel : null} />
      </TableCell>
      <TableCell>
        <Value field={field} value={difference.suggestedValue} label={existence ? null : valueLabel} />
      </TableCell>
      <TableCell>
        <Value field={field} value={difference.referenceValue} />
      </TableCell>
    </TableRow>
  );
}

type Props = { differences: SourceDifferencesPage } & SourceDifferenceFilter;

export default function SourceDifferences({ differences, field, source }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { report, results } = differences;

  if (!report) return <p>No report received yet.</p>;

  const updateQuery = (key: "field" | "source" | "page", value: string) => {
    const params = new URLSearchParams(searchParams);
    if (key !== "page") params.delete("page");
    if (value) params.set(key, value);
    else params.delete(key);
    const query = params.toString();
    router.push(query ? `${pathname}?${query}` : pathname);
  };
  const sources = [...new Set([...KNOWN_SOURCES, ...results.map((row) => row.source), ...(source ? [source] : [])])];
  const filtered = Boolean(field || source);

  return (
    <div className="flex flex-col gap-4">
      <p className="text-body text-gray-600">
        Last report: <time dateTime={report.reportedOn}>{DATE_FORMAT.format(new Date(report.reportedOn))}</time>,{" "}
        {report.count} difference{report.count === 1 ? "" : "s"}
      </p>
      {report.count === 0 ? (
        <p>No differences in the last report.</p>
      ) : (
        <>
          <div className="flex flex-wrap items-end gap-3">
            <label className="flex flex-col gap-1 text-body font-medium text-gray-700">
              Field
              <Select value={field ?? ""} onChange={(event) => updateQuery("field", event.target.value)}>
                <option value="">All</option>
                {Object.entries(SOURCE_DIFFERENCE_FIELDS).map(([value, title]) => (
                  <option key={value} value={value}>
                    {title}
                  </option>
                ))}
              </Select>
            </label>
            <label className="flex flex-col gap-1 text-body font-medium text-gray-700">
              Source
              <Select value={source ?? ""} onChange={(event) => updateQuery("source", event.target.value)}>
                <option value="">All</option>
                {sources.sort().map((name) => (
                  <option key={name} value={name}>
                    {name}
                  </option>
                ))}
              </Select>
            </label>
          </div>
          {filtered && (
            <p className="text-body text-gray-600">
              {differences.overallTotal} matching difference{differences.overallTotal === 1 ? "" : "s"}
            </p>
          )}
          {results.length === 0 ? (
            <p>No differences match these filters.</p>
          ) : (
            <div className="overflow-x-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    {["Place", "Field", "Source", "Source value", "Suggested", "Reference"].map((title) => (
                      <TableHead key={title}>{title}</TableHead>
                    ))}
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {results.map((difference, index) => (
                    // Rows have no identifier and a report may repeat one.
                    <Row key={index} difference={difference} />
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
          <Pagination
            currentPage={differences.page}
            totalPages={differences.totalPages}
            onPageChange={(page) => updateQuery("page", page > 1 ? String(page) : "")}
          />
        </>
      )}
    </div>
  );
}
