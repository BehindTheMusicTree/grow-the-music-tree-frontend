import { describe, it, expect, vi, beforeEach, afterEach } from "vitest";
import { NextRequest } from "next/server";
import { GET, POST, PATCH, DELETE } from "./route";

const getAdminIdTokenMock = vi.fn<(request: Request) => Promise<string | null>>();

vi.mock("@lib/auth", () => ({
  getAdminIdToken: (request: Request) => getAdminIdTokenMock(request),
}));

vi.mock("@lib/grow-api-upstream-url", () => ({
  getGrowApiUpstreamBaseUrl: () => "https://grow-api-staging.themusictree.org/v1",
}));

const reportRequestErrorMock = vi.fn<(...args: unknown[]) => boolean>();

vi.mock("@lib/sentry.server", () => ({
  reportRequestError: (...args: unknown[]) => reportRequestErrorMock(...args),
}));

function makeContext(path: string[]) {
  return { params: Promise.resolve({ path }) };
}

describe("grow-proxy route", () => {
  beforeEach(() => {
    getAdminIdTokenMock.mockResolvedValue(null);
  });

  afterEach(() => {
    reportRequestErrorMock.mockReset();
    vi.restoreAllMocks();
  });

  it("forwards anonymous GET requests to the upstream URL with a trailing slash and query string and no body", async () => {
    const fetchMock = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ ok: true }), { status: 200, headers: { "content-type": "application/json" } }),
      );

    const request = new NextRequest("http://localhost/api/grow-proxy/genres/?foo=bar");
    const response = await GET(request, makeContext(["genres"]));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://grow-api-staging.themusictree.org/v1/genres/?foo=bar");
    expect(init?.method).toBe("GET");
    expect((init?.headers as Record<string, string>)["X-API-Key"]).toBeUndefined();
    expect((init?.headers as Record<string, string>)["Authorization"]).toBeUndefined();
    expect(init?.body).toBeUndefined();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ ok: true });
  });

  it("forwards POST requests with the body, Content-Type and the admin's Bearer ID token", async () => {
    getAdminIdTokenMock.mockResolvedValue("admin-id-token");
    const fetchMock = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(
        new Response(JSON.stringify({ created: true }), {
          status: 201,
          headers: { "content-type": "application/json" },
        }),
      );

    const request = new NextRequest("http://localhost/api/grow-proxy/genres/tree/import/", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ name: "example" }),
    });
    const response = await POST(request, makeContext(["genres", "tree", "import"]));

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("https://grow-api-staging.themusictree.org/v1/genres/tree/import/");
    expect(init?.method).toBe("POST");
    const headers = init?.headers as Record<string, string>;
    expect(headers["X-API-Key"]).toBeUndefined();
    expect(headers["Authorization"]).toBe("Bearer admin-id-token");
    expect(headers["Content-Type"]).toBe("application/json");
    expect(init?.body).toBeInstanceOf(ArrayBuffer);
    expect(response.status).toBe(201);
    expect(await response.json()).toEqual({ created: true });
  });

  it.each([
    ["POST", POST],
    ["PATCH", PATCH],
    ["DELETE", DELETE],
  ])("returns 401 authentication_required for an anonymous %s without calling upstream", async (method, handler) => {
    const fetchMock = vi.spyOn(global, "fetch");

    const request = new NextRequest("http://localhost/api/grow-proxy/genres/some-uuid/", { method });
    const response = await handler(request, makeContext(["genres", "some-uuid"]));

    expect(fetchMock).not.toHaveBeenCalled();
    expect(response.status).toBe(401);
    expect(await response.json()).toMatchObject({
      code: 401,
      success: false,
      details: { code: "authentication_required" },
    });
  });

  it.each([
    [true, "1"],
    [false, null],
  ])("answers an empty 500 when the upstream cannot be reached (reported: %s)", async (reported, header) => {
    const error = new TypeError("fetch failed");
    vi.spyOn(global, "fetch").mockRejectedValue(error);
    vi.spyOn(console, "error").mockImplementation(() => {});
    reportRequestErrorMock.mockReturnValue(reported);

    const response = await GET(new NextRequest("http://localhost/api/grow-proxy/genres/?q=x"), makeContext(["genres"]));

    expect(response.status).toBe(500);
    expect(await response.text()).toBe("");
    expect(response.headers.get("x-error-reported")).toBe(header);
    expect(reportRequestErrorMock).toHaveBeenCalledWith(
      error,
      { path: "/api/grow-proxy/genres/", method: "GET", headers: {} },
      expect.objectContaining({ routePath: "/api/grow-proxy/[...path]", routeType: "route" }),
    );
  });

  it("does not report a request the visitor aborted", async () => {
    const controller = new AbortController();
    controller.abort();
    const error = new DOMException("aborted", "AbortError");
    vi.spyOn(global, "fetch").mockRejectedValue(error);
    const request = new NextRequest("http://localhost/api/grow-proxy/genres/", { signal: controller.signal });

    const response = await GET(request, makeContext(["genres"]));

    expect(response.status).toBe(499);
    expect(reportRequestErrorMock).not.toHaveBeenCalled();
  });

  it("passes through a non-2xx upstream status and body unchanged", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ detail: "not found" }), {
        status: 404,
        headers: { "content-type": "application/json" },
      }),
    );

    const request = new NextRequest("http://localhost/api/grow-proxy/genres/missing/");
    const response = await GET(request, makeContext(["genres", "missing"]));

    expect(response.status).toBe(404);
    expect(await response.json()).toEqual({ detail: "not found" });
  });

  it("forwards If-None-Match and passes an upstream 304 through with its ETag and no body", async () => {
    const fetchMock = vi
      .spyOn(global, "fetch")
      .mockResolvedValue(new Response(null, { status: 304, headers: { etag: '"abc"' } }));

    const request = new NextRequest("http://localhost/api/grow-proxy/genres/tree/", {
      headers: { "if-none-match": '"abc"' },
    });
    const response = await GET(request, makeContext(["genres", "tree"]));

    const [, init] = fetchMock.mock.calls[0];
    expect((init?.headers as Record<string, string>)["If-None-Match"]).toBe('"abc"');
    expect(response.status).toBe(304);
    expect(response.headers.get("etag")).toBe('"abc"');
    expect(response.headers.get("cache-control")).toBe("private, no-cache");
    expect(response.body).toBeNull();
  });

  it("keeps an immutable upstream Cache-Control and drops Content-Encoding from the inflated body", async () => {
    vi.spyOn(global, "fetch").mockResolvedValue(
      new Response(JSON.stringify({ type: "FeatureCollection", features: [] }), {
        status: 200,
        headers: {
          "content-type": "application/geo+json",
          "content-encoding": "gzip",
          etag: '"abc"',
          "cache-control": "public, max-age=31536000, immutable",
        },
      }),
    );

    const request = new NextRequest("http://localhost/api/grow-proxy/regions/map/files/abc/");
    const response = await GET(request, makeContext(["regions", "map", "files", "abc"]));

    expect(response.headers.get("cache-control")).toBe("public, max-age=31536000, immutable");
    expect(response.headers.get("content-type")).toBe("application/geo+json");
    expect(response.headers.get("content-encoding")).toBeNull();
    expect(response.headers.get("etag")).toBe('"abc"');
  });
});

it("does not revalidate or cache contextual song responses", async () => {
  const fetchMock = vi.spyOn(global, "fetch").mockResolvedValue(new Response("[]", { headers: { etag: "stale", "cache-control": "public, immutable", "x-playback-country": "AL" } }));
  const response = await GET(new NextRequest("http://localhost/api/grow-proxy/library/songs/", { headers: { "if-none-match": "stale" } }), makeContext(["library", "songs"]));
  expect(fetchMock.mock.calls[0][1]?.cache).toBe("no-store");
  expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>)["If-None-Match"]).toBeUndefined();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.has("etag")).toBe(false);
  expect(response.headers.get("x-playback-country")).toBe("AL");
  vi.restoreAllMocks();
});

it("does not revalidate or cache selection counts, which depend on the viewer country", async () => {
  const fetchMock = vi.spyOn(global, "fetch").mockResolvedValue(new Response("{}", { headers: { etag: "stale", "x-playback-country": "AL" } }));
  const response = await GET(new NextRequest("http://localhost/api/grow-proxy/genres/selection-counts/", { headers: { "if-none-match": "stale" } }), makeContext(["genres", "selection-counts"]));
  expect(fetchMock.mock.calls[0][1]?.cache).toBe("no-store");
  expect((fetchMock.mock.calls[0][1]?.headers as Record<string, string>)["If-None-Match"]).toBeUndefined();
  expect(response.headers.get("cache-control")).toBe("private, no-store");
  expect(response.headers.get("x-playback-country")).toBe("AL");
  vi.restoreAllMocks();
});
