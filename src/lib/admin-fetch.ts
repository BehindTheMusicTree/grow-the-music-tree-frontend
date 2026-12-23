import "server-only";
import { headers } from "next/headers";
import { getAdminIdToken } from "@lib/auth";
import { getGrowApiUpstreamBaseUrl } from "@lib/grow-api-upstream-url";

/** Throws on any error status but 404, which callers handle themselves. */
export async function fetchAsAdmin(path: string): Promise<Response> {
  // Messages reach the logs and Sentry: the query can hold what an admin typed.
  const route = path.split("?")[0];
  const idToken = await getAdminIdToken({ headers: await headers() });
  if (!idToken) throw new Error(`Not signed in as admin, cannot fetch ${route}`);
  const response = await fetch(`${getGrowApiUpstreamBaseUrl().replace(/\/+$/, "")}/${path}`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (!response.ok && response.status !== 404) throw new Error(`Failed to fetch ${route}: ${response.status}`);
  return response;
}
