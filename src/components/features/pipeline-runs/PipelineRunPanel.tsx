"use client";

import { useCallback, useEffect, useId, useRef, useSyncExternalStore } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { z } from "zod";
import { Button, StepList } from "@behindthemusictree/ui";
import {
  AppError,
  ErrorCode,
  INLINE_ERROR_META,
  isFallbackToastable,
  useFetchWrapper,
  useQueryWithParse,
  useValidatedMutation,
} from "@behindthemusictree/grow-core/transport";
import { InlineError } from "@behindthemusictree/grow-ui/feedback";
import { formatDuration } from "@components/features/import-runs/importedOn";
import {
  KIND_LABELS,
  STAGE_LABELS,
  asLatest,
  UPLOAD_STAGES,
  WIKIDATA_JOIN_LABEL,
  foregroundStepDetails,
  isPipelineRunActive,
  originOf,
  stepsOf,
  wikidataRetryLabel,
  wikidataStepsOf,
} from "@components/features/pipeline-runs/labels";
import { notifyBackendFailure } from "@lib/backend-error-toast";
import { getGrowBackendBaseUrl } from "@lib/site-urls";
import {
  PIPELINE_RUN_LATEST_QUERY_KEY,
  PIPELINE_RUN_STAGES,
  stageIndexOf,
  PipelineRunLatestSchema,
  PipelineRunRequestSchema,
  type ImportProgress,
  type PipelineRunKind,
  type PipelineRunLatest,
  type PipelineRunRequest,
} from "@schemas/api/pipeline-runs";

const POLL_INTERVAL_MS = 5000;

/** Each stage weighs its median duration; a stage without one takes the median of the known ones, and no medians means equal weights. */
function stageWeights(kind: PipelineRunKind, typical: PipelineRunLatest["typicalStageSeconds"]): number[] {
  const medians = PIPELINE_RUN_STAGES[kind].map((stage) => typical?.foreground[stage]);
  const known = medians.filter((median): median is number => median !== undefined).sort((a, b) => a - b);
  if (known.length === 0) return medians.map(() => 1);
  const middle = known.length >> 1;
  const fallback = known.length % 2 ? known[middle] : (known[middle - 1] + known[middle]) / 2;
  return medians.map((median) => median ?? fallback);
}

/** Fraction of the run done, or null when there's no bar to show. */
function progressOf({
  kind,
  status,
  stage,
  stageCurrent,
  stageTotal,
  typicalStageSeconds,
}: PipelineRunLatest): number | null {
  if (status === "succeeded") return 1;
  if (status === "queued") return 0;
  if (status !== "running") return null;
  const weights = stageWeights(kind, typicalStageSeconds);
  const index = stage ? Math.max(stageIndexOf(kind, stage), 0) : 0;
  const sub =
    stage && UPLOAD_STAGES.includes(stage) && stageCurrent !== null && stageTotal ? stageCurrent / stageTotal : 0;
  const done = weights.slice(0, index).reduce((sum, weight) => sum + weight, 0) + weights[index] * sub;
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  // Medians are rounded to whole seconds, so a degenerate set can sum to 0.
  return total > 0 ? done / total : index / weights.length;
}

function labelOf({ kind, status, stage, stageCurrent, stageTotal, error, stepTelemetry }: PipelineRunRequest): string {
  switch (status) {
    case "queued":
      return "Queued";
    case "running": {
      if (kind === "sync_artists" && stage === null) return "Preparing";
      const waitingForWikidata =
        stage === "building_genres" && stepTelemetry?.foreground.some((step) => step.stage === "building_genres");
      const label = waitingForWikidata ? WIKIDATA_JOIN_LABEL : STAGE_LABELS[stage ?? "fetching_rules"];
      return stage && UPLOAD_STAGES.includes(stage) && stageCurrent !== null && stageTotal !== null
        ? `${label} (${stageCurrent}/${stageTotal})`
        : label;
    }
    case "succeeded":
      return kind === "curation" ? "Applied" : kind === "sync" ? "Reimported" : "Completed";
    case "failed":
      if (stage === "ingesting_geohistory") return `Failed — ${STAGE_LABELS[stage]}: ${error ?? "unknown error"}`;
      return `Failed: ${error ?? "unknown error"}`;
    case "superseded":
      return "Already applied by the nightly run";
    case "cancelled":
      return "Cancelled";
    case "expired":
      return "Expired (no sign of life for 30 min)";
  }
}

/** Current time, ticking every second while `ticking`; null on the server so hydration matches. */
function useNow(ticking: boolean) {
  const subscribe = useCallback(
    (onTick: () => void) => {
      if (!ticking) return () => {};
      const id = setInterval(onTick, 1000);
      return () => clearInterval(id);
    },
    [ticking],
  );
  return useSyncExternalStore(
    subscribe,
    () => Math.floor(Date.now() / 1000) * 1000,
    () => null,
  );
}

const START_DATE_FORMAT = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "2-digit",
  timeZone: "Europe/Paris",
});
const START_TIME_FORMAT = new Intl.DateTimeFormat("en-GB", {
  hour: "2-digit",
  minute: "2-digit",
  timeZone: "Europe/Paris",
});

function durationOf({ status, startedOn, finishedOn }: PipelineRunRequest, now: number | null) {
  if (!startedOn || status === "queued") return null;
  const startedAt = new Date(startedOn);
  const started = `started on ${START_DATE_FORMAT.format(startedAt)} at ${START_TIME_FORMAT.format(startedAt)}`;
  if (finishedOn) return `${started} · total duration: ${formatDuration(startedOn, finishedOn)}`;
  if (status === "running" && now !== null) return `${started} · elapsed: ${formatDuration(startedOn, now)}`;
  return started;
}

const TERMINAL_IMPORT_STATES: readonly string[] = ["succeeded", "failed", "interrupted"];

/** Progress of the merge Grow runs for the current pipeline run, hidden once its attempt is over. */
function ImportProgressNote({ progress, now }: { progress: ImportProgress; now: number | null }) {
  if (TERMINAL_IMPORT_STATES.includes(progress.state)) return null;
  const parts = [
    progress.step
      ? `Merge: step ${progress.step}${progress.stepStartedAt && now !== null ? ` for ${formatDuration(progress.stepStartedAt, now)}` : ""}`
      : "Merge: waiting",
    `attempt ${progress.attempt}`,
    progress.heartbeatAt && now !== null
      ? `last sign of life ${formatDuration(progress.heartbeatAt, now)} ago`
      : null,
    progress.sql.waitEventType
      ? `SQL wait: ${progress.sql.waitEventType} (${progress.sql.blockerCount ?? 0} blocker${progress.sql.blockerCount === 1 ? "" : "s"})`
      : null,
    progress.bootstrap ? "bootstrap (first graph import, can take several hours)" : null,
  ];
  return (
    <>
      <p className="text-body text-gray-600">{parts.filter(Boolean).join(" · ")}</p>
      {progress.observabilityStale && (
        <p role="status" className="text-body text-red-600">
          No recent sign of life from the merge: the progress shown may be stale.
        </p>
      )}
    </>
  );
}

type Props = { pendingCount: number; initialRequest: PipelineRunLatest | null };

/** Launches a curation run, a full ingestion or a Gold sync, follows its progress and cancels it. */
export default function PipelineRunPanel({ pendingCount, initialRequest }: Props) {
  const wikidataHeadingId = useId();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { fetch } = useFetchWrapper(getGrowBackendBaseUrl);
  const { data: request = null, refetch, isError: pollFailed } = useQueryWithParse({
    queryKey: PIPELINE_RUN_LATEST_QUERY_KEY,
    queryFn: () => fetch("pipeline/runs/latest/", true, {}, undefined, false),
    schema: PipelineRunLatestSchema.nullable(),
    context: "PipelineRunPanel",
    initialData: initialRequest,
    meta: INLINE_ERROR_META,
    refetchInterval: (query) => (isPipelineRunActive(query.state.data) ? POLL_INTERVAL_MS : false),
  });
  // 409 (a run is active, or the run already ended) or 400 (nothing left to curate): show the up-to-date state.
  // Field errors render inline; a toast is for what they miss and survives the refresh redirecting to sign-in.
  const onError = (error: Error) => {
    // The AppError test leaves out a schema failure, which already shows inline.
    if (error instanceof AppError && error.code !== ErrorCode.CLIENT_CONFLICT && isFallbackToastable(error, "mutation")) {
      notifyBackendFailure(error);
    }
    refetch();
    router.refresh();
  };
  const onSuccess = async (updated: PipelineRunRequest) => {
    await queryClient.cancelQueries({ queryKey: PIPELINE_RUN_LATEST_QUERY_KEY });
    queryClient.setQueryData<PipelineRunLatest | null>(PIPELINE_RUN_LATEST_QUERY_KEY, (cached) =>
      asLatest(updated, cached),
    );
  };
  const launch = useValidatedMutation({
    inputSchema: z.enum(["curation", "full", "sync"]),
    outputSchema: PipelineRunRequestSchema,
    meta: { blocking: false, ...INLINE_ERROR_META },
    mutationFn: (kind) =>
      fetch("pipeline/runs/", true, { method: "POST", body: JSON.stringify({ kind }) }, undefined, false),
    onSuccess,
    onError,
  });
  const cancel = useValidatedMutation({
    inputSchema: z.string().uuid(),
    outputSchema: PipelineRunRequestSchema,
    meta: { blocking: false, ...INLINE_ERROR_META },
    mutationFn: (uuid) =>
      fetch(`pipeline/runs/${uuid}/cancel/`, true, { method: "POST" }, undefined, false),
    onSuccess,
    onError,
  });

  const runKey = request && `${request.uuid}:${request.status}`;
  const lastRunKey = useRef(runKey);
  useEffect(() => {
    // Refreshes the server-rendered run history and counts (pending curation edits, latest imports) on every
    // launch and status change, so the history follows the live run instead of catching up once it lands.
    if (lastRunKey.current === runKey) return;
    lastRunKey.current = runKey;
    router.refresh();
  }, [runKey, router]);

  const active = isPipelineRunActive(request);
  const progress = request && progressOf(request);
  const now = useNow(request?.status === "running");
  const duration = request && durationOf(request, now);
  const legacySteps = request && stepsOf(request);
  const steps = legacySteps && request ? foregroundStepDetails(legacySteps, request, now) : [];
  const wikidataSteps = request ? wikidataStepsOf(request, now) : [];
  const retry = request && wikidataRetryLabel(request);

  return (
    <section className="flex flex-col gap-2" aria-label="Pipeline runs">
      <div className="flex flex-wrap gap-2">
        <Button
          onClick={() => launch.mutate("curation")}
          disabled={pendingCount === 0 || active || (launch.isPending && launch.variables !== "curation")}
          pending={launch.isPending && launch.variables === "curation"}
        >
          Apply curation
        </Button>
        <Button
          onClick={() =>
            window.confirm("Launch a full ingestion? The run takes several hours.") && launch.mutate("full")
          }
          disabled={active || (launch.isPending && launch.variables !== "full")}
          pending={launch.isPending && launch.variables === "full"}
        >
          Launch a full ingestion
        </Button>
        <Button
          onClick={() => launch.mutate("sync")}
          disabled={active || (launch.isPending && launch.variables !== "sync")}
          pending={launch.isPending && launch.variables === "sync"}
        >
          Reimport the latest Gold
        </Button>
        {request && active && (
          <Button onClick={() => cancel.mutate(request.uuid)} disabled={request.cancelRequested || cancel.isPending}>
            {request.cancelRequested ? "Cancellation requested…" : "Cancel"}
          </Button>
        )}
      </div>
      {pollFailed && (
        <InlineError message="Could not load the run status." retryLabel="Retry" onRetry={() => void refetch()} />
      )}
      {request && (
        <div className="flex flex-col gap-1">
          {progress !== null && (
            <progress value={progress} max={1} aria-label="Run progress" className="w-full" />
          )}
          {steps.length > 0 && (
            <StepList
              aria-label="Run steps"
              statusLabels={{ done: "done", current: "in progress", pending: "upcoming", failed: "interrupted" }}
              steps={steps}
            />
          )}
          {wikidataSteps.length > 0 && (
            <div className="mt-2 flex flex-col gap-1">
              <p id={wikidataHeadingId} className="text-body font-medium">
                Wikidata and Geohistory chain
              </p>
              <StepList
                aria-labelledby={wikidataHeadingId}
                statusLabels={{ done: "done", current: "in progress", pending: "upcoming", failed: "interrupted" }}
                steps={wikidataSteps}
              />
            </div>
          )}
          {request.status === "running" && request.activeImport && (
            <ImportProgressNote progress={request.activeImport} now={now} />
          )}
          {retry && (
            <p role="status" className="text-body text-gray-600">
              {retry}
            </p>
          )}
          <p aria-live="polite" className={request.status === "failed" ? "text-red-600" : "text-gray-700"}>
            {KIND_LABELS[request.kind]}: {labelOf(request)}
          </p>
          <p className="text-body text-gray-600">
            {originOf(request)}
            {duration && ` · ${duration}`}
          </p>
          {request.status === "running" &&
            (request.stage === "importing_graph" ||
              request.stage === "merging_songs" ||
              request.stage === "merging_artists" ||
              request.stage === "merging_region_map") && (
              <p className="text-body text-gray-600">
                Cancelling lets a merge already started run to completion.
              </p>
            )}
        </div>
      )}
      {[...launch.formErrors, ...cancel.formErrors].map((error, index) => (
        <p key={index} className="text-red-500">
          {error.message}
        </p>
      ))}
    </section>
  );
}
