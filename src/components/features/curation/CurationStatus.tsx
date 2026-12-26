import type { CurationEntry, CurationStatus as Status } from "@schemas/api/curation";

const DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Europe/Paris",
});

/** Whether the pipeline hasn't applied this entry's last edit yet; unknown (false) before its first run. */
export function isPendingCurationEntry(entry: CurationEntry, appliedExportOn: string | null) {
  return appliedExportOn !== null && Date.parse(entry.updatedOn ?? entry.createdOn) > Date.parse(appliedExportOn);
}

export default function CurationStatus({ status }: { status: Status }) {
  const { appliedExportOn, pendingCount } = status;
  return (
    <p role="status" className="p-3 text-yellow-900 bg-yellow-50 border border-yellow-500 rounded-md">
      {appliedExportOn ? (
        <>
          Last pipeline run applied on{" "}
          <time dateTime={appliedExportOn}>{DATE_FORMAT.format(new Date(appliedExportOn))}</time>.{" "}
        </>
      ) : (
        "No pipeline run recorded. "
      )}
      {pendingCount === 0
        ? "No pending change."
        : `${pendingCount} pending change${pendingCount > 1 ? "s" : ""}, applied at the next run or with “Apply curation” below.`}
    </p>
  );
}
