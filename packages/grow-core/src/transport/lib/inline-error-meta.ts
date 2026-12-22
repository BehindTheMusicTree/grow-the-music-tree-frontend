/** Query/mutation `meta` for an area that renders its own failure, so the fallback toast stays silent. */
export const INLINE_ERROR_META = { errorDisplay: "inline" } as const;

export const hasInlineErrorDisplay = (meta: unknown): boolean =>
  typeof meta === "object" && meta !== null && (meta as { errorDisplay?: unknown }).errorDisplay === "inline";
