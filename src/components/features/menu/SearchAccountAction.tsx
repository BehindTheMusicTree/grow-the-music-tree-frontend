"use client";

import { useAccountHost } from "./AccountHost";

export function SearchAccountAction() {
  const { setSearchSlot } = useAccountHost();
  return <div data-search-account ref={setSearchSlot} />;
}
