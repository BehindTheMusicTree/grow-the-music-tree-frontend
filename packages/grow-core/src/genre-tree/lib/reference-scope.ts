/** Genre trees, counts, catalogues and song selections are read from the reference tree only. */
export type GenreScope = "reference";

/** Fails before any request so an invalid scope cannot read the reference catalogue. */
export function assertReferenceScope(scope: unknown): asserts scope is GenreScope {
  if (scope !== "reference") throw new Error(`Genre data requires the reference scope, received ${String(scope)}`);
}
