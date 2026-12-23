import type { GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import { withGenreIds } from "./muse-demo";

export type PlaygroundFixture = "world" | "control";

/** The recorded phone gesture (browser/android/physical/recorded-pinch*.ts) and the URL the
 * trusted replay harness on origin/main opens: it predates the fixture parameter, so an URL with
 * exactly these keys still selects the control fixture. Remove once the harness sends fixture=control. */
const LEGACY_REPLAY_VIEW = "3092.0,82.0,0.467737";
const UUID_V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export type ResolvedFixture = { fixture: PlaygroundFixture; legacyReplay: boolean };

/** Chooses the fixture once at boot. Absent → world; any other value that is not exactly one of
 * the two names is an error, so a typo never silently loads a different dataset. */
export function resolveFixture(search: string): ResolvedFixture {
  const params = new URLSearchParams(search);
  const values = params.getAll("fixture");
  if (values.length === 0) {
    const keys = [...new Set(params.keys())].sort();
    const legacyReplay =
      keys.length === 2 &&
      keys[0] === "replay" &&
      keys[1] === "view" &&
      params.getAll("view").length === 1 &&
      params.get("view") === LEGACY_REPLAY_VIEW &&
      params.getAll("replay").length === 1 &&
      UUID_V4.test(params.get("replay") ?? "");
    return legacyReplay ? { fixture: "control", legacyReplay: true } : { fixture: "world", legacyReplay: false };
  }
  if (values.length !== 1 || (values[0] !== "world" && values[0] !== "control")) {
    throw new Error(`Expected exactly one fixture=world or fixture=control, got: ${values.join(", ") || "(empty)"}`);
  }
  return { fixture: values[0], legacyReplay: false };
}

/** Loads the selected dataset only: the other JSON is never fetched or bundled into this chunk. */
export function loadFixture(fixture: PlaygroundFixture): Promise<GenreTreeNode[]> {
  return fixture === "world"
    ? import("./fixtures/genre-tree.json").then((m) => withGenreIds(m.default as GenreTreeNode[]))
    : import("./fixtures/gesture-control.json").then((m) => withGenreIds(m.default as GenreTreeNode[]));
}
