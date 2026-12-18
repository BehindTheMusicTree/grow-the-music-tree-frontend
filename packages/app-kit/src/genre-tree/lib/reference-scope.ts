import type { Scope } from "../../transport/lib/scope";

/** Genre trees, counts and catalogues only exist on the reference scope; personal scope has no genre reads. */
export type GenreScope = Extract<Scope, "reference">;

/** Fails before any request so a forced personal scope cannot read the reference catalogue. */
export function assertReferenceScope(scope: unknown): asserts scope is GenreScope {
  if (scope !== "reference") throw new Error(`Genre data requires the reference scope, received ${String(scope)}`);
}
