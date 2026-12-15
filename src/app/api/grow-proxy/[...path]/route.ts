import { NextRequest, NextResponse } from "next/server";
import { getGrowApiUpstreamBaseUrl } from "@lib/grow-api-upstream-url";
import { viewerContextHeaders } from "@lib/viewer-context";
import { getAdminIdToken } from "@lib/auth";

const AUTHENTICATION_REQUIRED_MESSAGE = "Authentication credentials were not provided.";

async function forward(request: NextRequest, path: string[]): Promise<NextResponse> {
  const upstreamBase = getGrowApiUpstreamBaseUrl().replace(/\/+$/, "");
  const upstreamUrl = `${upstreamBase}/${path.join("/")}/${request.nextUrl.search}`;

  const hasBody = request.method !== "GET" && request.method !== "HEAD";
  const idToken = await getAdminIdToken(request);
  if (hasBody && !idToken) {
    return NextResponse.json(
      {
        code: 401,
        message: AUTHENTICATION_REQUIRED_MESSAGE,
        success: false,
        details: { message: AUTHENTICATION_REQUIRED_MESSAGE, code: "authentication_required" },
      },
      { status: 401 },
    );
  }

  const contentType = request.headers.get("content-type");
  // Playable counts depend on the viewer country, so they are never cached or revalidated like songs.
  const contextual =
    path[0] === "library" || path[0] === "playback" || path.includes("tracks") || (path[0] === "genres" && path[1] === "selection-counts");
  const ifNoneMatch = contextual ? null : request.headers.get("if-none-match");

  const upstreamResponse = await fetch(upstreamUrl, {
    method: request.method,
    ...(contextual ? { cache: "no-store" as const } : {}),
    headers: {
      ...viewerContextHeaders(request.headers),
      ...(idToken ? { Authorization: `Bearer ${idToken}` } : {}),
      ...(contentType ? { "Content-Type": contentType } : {}),
      ...(ifNoneMatch ? { "If-None-Match": ifNoneMatch } : {}),
    },
    body: hasBody ? await request.arrayBuffer() : undefined,
  });

  const etag = upstreamResponse.headers.get("etag");
  const upstreamCacheControl = upstreamResponse.headers.get("cache-control");
  // An immutable upstream body (content-addressed) is cached for good; any other ETag body is revalidated with
  // If-None-Match on every fetch. Content-Encoding is not forwarded: fetch has already inflated the body.
  const cacheControl = upstreamCacheControl?.includes("immutable") ? upstreamCacheControl : "private, no-cache";
  const headers: Record<string, string> = {
    "Content-Type": upstreamResponse.headers.get("content-type") ?? "application/json",
    ...(contextual && upstreamResponse.headers.has("x-playback-country")
      ? { "X-Playback-Country": upstreamResponse.headers.get("x-playback-country")! }
      : {}),
    ...(contextual ? { "Cache-Control": "private, no-store" } : etag ? { ETag: etag, "Cache-Control": cacheControl } : {}),
  };

  if (upstreamResponse.status === 304) {
    return new NextResponse(null, { status: 304, headers });
  }
  return new NextResponse(upstreamResponse.body, { status: upstreamResponse.status, headers });
}

type RouteContext = { params: Promise<{ path: string[] }> };

export async function GET(request: NextRequest, { params }: RouteContext) {
  return forward(request, (await params).path);
}
export async function POST(request: NextRequest, { params }: RouteContext) {
  return forward(request, (await params).path);
}
export async function PUT(request: NextRequest, { params }: RouteContext) {
  return forward(request, (await params).path);
}
export async function PATCH(request: NextRequest, { params }: RouteContext) {
  return forward(request, (await params).path);
}
export async function DELETE(request: NextRequest, { params }: RouteContext) {
  return forward(request, (await params).path);
}
