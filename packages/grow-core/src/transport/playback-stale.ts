/**
 * A country-dependent response whose refresh kept the same playback context, so the request is not
 * cancelled and cannot be re-keyed. Playback queries and track list pages retry it once, like a
 * stale-context abort. A play's final attempt (`fetchLatest`) throws it too, so the play can report it.
 */
export class PlaybackCountryMismatch extends Error {
  constructor() {
    super("Playback country did not settle after a refresh");
    this.name = "PlaybackCountryMismatch";
  }
}

/** True for the stale-context outcomes a playback query or track list page retries once with no delay. */
export const isStalePlaybackRetryable = (error: unknown): boolean =>
  (error instanceof DOMException && error.name === "AbortError") || error instanceof PlaybackCountryMismatch;
