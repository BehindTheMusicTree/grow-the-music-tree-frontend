import "server-only";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { getAdminIdToken } from "@lib/auth";
import { getGrowApiUpstreamBaseUrl } from "@lib/grow-api-upstream-url";

const SESSION_REJECTED_HREF = "/admin?error=SessionRejected";

/**
 * Redirects to /admin when the session is refused. Throws on any other error status but 404, which callers handle
 * themselves.
 */
export async function fetchAsAdmin(path: string): Promise<Response> {
  // Messages reach the logs and Sentry: the query can hold what an admin typed.
  const route = path.split("?")[0];
  const idToken = await getAdminIdToken({ headers: await headers() });
  if (!idToken) redirect(SESSION_REJECTED_HREF);
  const response = await fetch(`${getGrowApiUpstreamBaseUrl().replace(/\/+$/, "")}/${path}`, {
    cache: "no-store",
    headers: { Authorization: `Bearer ${idToken}` },
  });
  if (response.status === 401 || response.status === 403) redirect(SESSION_REJECTED_HREF);
  if (!response.ok && response.status !== 404) throw new Error(`Failed to fetch ${route}: ${response.status}`);
  return response;
}
