import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient, ErrorCode } from "@behindthemusictree/grow-core/transport";
import type { PipelineRunLatest } from "@schemas/api/pipeline-runs";
import PipelineRunPanel from "./PipelineRunPanel";

const refresh = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh }) }));
const notify = vi.fn();
vi.mock("@lib/backend-error-toast", () => ({ notifyBackendFailure: (error: Error) => notify(error) }));
vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api/grow-proxy" }));

const running: PipelineRunLatest = {
  uuid: "11111111-1111-4111-8111-111111111111", kind: "sync", trigger: "manual", requestedBy: null,
  status: "running", stage: null, stageCurrent: null, stageTotal: null, error: null, cancelRequested: false,
  requestedOn: "2026-10-12T10:00:00Z", startedOn: null, heartbeatOn: null, finishedOn: null,
  activeImport: null, typicalStageSeconds: null,
};

const respond = (status: number, body: object | string) => {
  const response = new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  // Errors are classified as backend ones from the response URL.
  Object.defineProperty(response, "url", { value: "/api/grow-proxy/pipeline/runs/" });
  return response;
};

const actions = [
  ["launch", null, "Réimporter le dernier Gold"],
  ["cancel", running, "Annuler"],
] as const;

async function fail(status: number, body: object | string, latest: PipelineRunLatest | null, button: string) {
  const onFallbackError = vi.fn();
  vi.stubGlobal("fetch", vi.fn().mockImplementation(async (_url, options?: RequestInit) =>
    options?.method === "POST" ? respond(status, body) : respond(200, latest ?? {}),
  ));
  const client = createQueryClient({ onFallbackError });
  render(<QueryClientProvider client={client}><PipelineRunPanel pendingCount={1} initialRequest={latest} /></QueryClientProvider>);
  fireEvent.click(screen.getByRole("button", { name: button }));
  await waitFor(() => expect(refresh).toHaveBeenCalled());
  return { onFallbackError, toasts: () => [...onFallbackError.mock.calls, ...notify.mock.calls].map(([error]) => error) };
}

describe.each(actions)("PipelineRunPanel %s failures", (_, latest, button) => {
  afterEach(() => { cleanup(); vi.unstubAllGlobals(); refresh.mockReset(); notify.mockReset(); });

  it.each([
    [401, ErrorCode.BACKEND_UNAUTHORIZED],
    [503, ErrorCode.BACKEND_UNAVAILABLE],
    [429, ErrorCode.CLIENT_RATE_LIMITED],
    [418, ErrorCode.CLIENT_UNKNOWN],
  ])("toasts HTTP %s once", async (status, code) => {
    const { toasts } = await fail(status, {}, latest, button);

    expect(toasts()).toEqual([expect.objectContaining({ code })]);
  });

  it("does not toast a 409, which only refreshes the state", async () => {
    const { toasts } = await fail(409, {}, latest, button);

    expect(toasts()).toEqual([]);
  });

  it("shows field errors of a 400 without a toast", async () => {
    const body = { details: { fieldErrors: { pendingCount: [{ message: "No curation edit to apply" }] } } };
    const { toasts } = await fail(400, body, latest, button);

    expect(await screen.findByText("No curation edit to apply")).toBeInTheDocument();
    expect(toasts()).toEqual([]);
  });

  it("toasts a body that is not JSON once", async () => {
    const { toasts } = await fail(200, "<html>", latest, button);

    expect(toasts()).toEqual([expect.objectContaining({ code: ErrorCode.BACKEND_INVALID_RESPONSE })]);
  });

  it("shows an invalid response inline only", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { toasts } = await fail(200, {}, latest, button);

    expect(await screen.findByText("Invalid response from server")).toBeInTheDocument();
    expect(toasts()).toEqual([]);
  });
});
