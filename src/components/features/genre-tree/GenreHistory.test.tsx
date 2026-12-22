import { describe, it, expect, vi, afterEach } from "vitest";
import { render, screen, cleanup, within, fireEvent } from "@testing-library/react";
import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import { BackendError, ErrorCode, createQueryClient } from "@behindthemusictree/grow-core/transport";
import GenreHistory from "./GenreHistory";

const fetchMock = vi.fn();

vi.mock("@lib/site-urls", () => ({ getGrowBackendBaseUrl: () => "/api/grow-proxy" }));
vi.mock("@behindthemusictree/grow-core/transport", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@behindthemusictree/grow-core/transport")>()),
  useFetchWrapper: () => ({ fetch: fetchMock }),
  useQueryWithParse: ({
    queryFn,
    schema,
    ...options
  }: {
    queryKey: unknown[];
    queryFn: () => Promise<unknown>;
    schema: z.ZodTypeAny;
  }) => useQuery({ ...options, queryFn: async () => schema.parse(await queryFn()) }),
}));

const GENRE_UUID = "11111111-1111-4111-8111-111111111111";

function renderHistory() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <GenreHistory genreUuid={GENRE_UUID} />
    </QueryClientProvider>,
  );
}

const entry = (overrides: Record<string, unknown>) => ({
  uuid: crypto.randomUUID(),
  actorPseudo: null,
  oldValue: null,
  newValue: null,
  createdOn: "2026-09-30T10:00:00Z",
  ...overrides,
});

describe("GenreHistory", () => {
  afterEach(() => {
    cleanup();
    fetchMock.mockReset();
  });

  it("shows one inline error with Retry and no fallback toast when the history fails", async () => {
    const onFallbackError = vi.fn();
    const client = createQueryClient({ onFallbackError });
    client.setDefaultOptions({ queries: { retry: false } });
    fetchMock.mockRejectedValueOnce(new BackendError(ErrorCode.BACKEND_INTERNAL_ERROR));
    render(
      <QueryClientProvider client={client}>
        <GenreHistory genreUuid={GENRE_UUID} />
      </QueryClientProvider>,
    );

    expect(await screen.findByRole("alert")).toHaveTextContent("Could not load modifications.");
    expect(onFallbackError).not.toHaveBeenCalled();

    fetchMock.mockResolvedValueOnce([entry({ action: "created" })]);
    fireEvent.click(screen.getByRole("button", { name: "Retry" }));

    expect(await screen.findByRole("listitem")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).not.toBeInTheDocument();
  });

  it("lists entries in the order the API returns them (newest first) with human labels", async () => {
    fetchMock.mockResolvedValue([
      entry({ action: "renamed", actorPseudo: "alice", oldValue: "Pub Rock", newValue: "Pub rock" }),
      entry({ action: "parent_changed", actorPseudo: "bob", oldValue: "Rock", newValue: "Punk" }),
      entry({ action: "created", createdOn: "2026-01-01T00:00:00Z" }),
    ]);

    renderHistory();

    const items = within(await screen.findByRole("list")).getAllByRole("listitem");
    expect(fetchMock).toHaveBeenCalledWith(`genres/${GENRE_UUID}/history/`, true, false);
    expect(items).toHaveLength(3);
    expect(items[0]).toHaveTextContent("Renamed Pub Rock → Pub rock by alice");
    expect(items[1]).toHaveTextContent("Moved from Rock to Punk by bob");
    expect(items[2]).toHaveTextContent("Created by Pipeline");
    expect(screen.getByText(new Date("2026-01-01T00:00:00Z").toLocaleDateString())).toHaveAttribute(
      "dateTime",
      "2026-01-01T00:00:00Z",
    );
  });

  it("labels side changes, the action an admin side toggle records", async () => {
    fetchMock.mockResolvedValue([
      entry({ action: "side_changed", actorPseudo: "alice", oldValue: "core", newValue: "pop" }),
      entry({
        action: "parent_changed",
        actorPseudo: "alice",
        oldValue: "Mainstream Pop",
        newValue: "Rhythm and blues",
      }),
    ]);

    renderHistory();

    const items = within(await screen.findByRole("list")).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Side changed core → pop by alice");
    expect(items[1]).toHaveTextContent("Moved from Mainstream Pop to Rhythm and blues by alice");
  });

  it("shows a dash when the genre has no modifications", async () => {
    fetchMock.mockResolvedValue([]);

    renderHistory();

    expect(await screen.findByText("—")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Modifications" })).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("keeps the history visible when the API adds an action", async () => {
    fetchMock.mockResolvedValue([
      entry({ action: "description_changed", actorPseudo: "alice" }),
      entry({ action: "created" }),
    ]);

    renderHistory();

    const items = within(await screen.findByRole("list")).getAllByRole("listitem");
    expect(items).toHaveLength(2);
    expect(items[0]).toHaveTextContent("Modified by alice");
    expect(items[1]).toHaveTextContent("Created by Pipeline");
  });

  it("renders known and future rows carrying extra keys", async () => {
    fetchMock.mockResolvedValue([
      entry({ action: "created", extra: 1 }),
      entry({ action: "description_changed", actorPseudo: "alice", extra: 1 }),
    ]);

    renderHistory();

    const items = within(await screen.findByRole("list")).getAllByRole("listitem");
    expect(items[0]).toHaveTextContent("Created by Pipeline");
    expect(items[1]).toHaveTextContent("Modified by alice");
  });

  it("shows dashes when the old and new values are null", async () => {
    fetchMock.mockResolvedValue([entry({ action: "renamed" })]);

    renderHistory();

    expect(await screen.findByText(/Renamed — → —/)).toBeInTheDocument();
  });

  it("shows an error when the date is not ISO 8601", async () => {
    fetchMock.mockResolvedValue([entry({ action: "created", createdOn: "yesterday" })]);

    renderHistory();

    expect(await screen.findByText("Could not load modifications.")).toBeInTheDocument();
  });

  it.each([42, " \t"])("shows an error when the action is malformed (%j)", async (action) => {
    fetchMock.mockResolvedValue([entry({ action })]);

    renderHistory();

    expect(await screen.findByText("Could not load modifications.")).toBeInTheDocument();
  });

  it("frames the entries in a titled Modifications section", async () => {
    fetchMock.mockResolvedValue([entry({ action: "created" })]);

    renderHistory();

    const list = await screen.findByRole("list");
    const toggle = screen.getByRole("button", { name: "Modifications" });
    expect(toggle.closest("section")).toContainElement(list);
  });
});
