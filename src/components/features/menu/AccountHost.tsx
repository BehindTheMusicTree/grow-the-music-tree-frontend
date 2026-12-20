"use client";

import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { useMediaQuery } from "@hooks/useMediaQuery";
import { UserMenu } from "./UserMenu";

// Below md the search bar hosts the account trigger; the default slot is the top-right corner otherwise.
const NARROW_QUERY = "(max-width: 767px)";

type AccountHostValue = {
  setDefaultSlot: (element: HTMLDivElement | null) => void;
  setSearchSlot: (element: HTMLDivElement | null) => void;
};

const AccountHostContext = createContext<AccountHostValue | null>(null);

export function useAccountHost(): AccountHostValue {
  const value = useContext(AccountHostContext);
  if (value === null) throw new Error("useAccountHost must be used inside AccountHost");
  return value;
}

/**
 * Owns one UserMenu instance for the whole app. Its open state survives a slot change, so the menu stays open when
 * the search bar mounts beneath it. The DOM container is moved between slots, never remounted by React.
 */
export function AccountHost({ children }: { children: ReactNode }) {
  const [container] = useState(() => (typeof document === "undefined" ? null : document.createElement("div")));
  const [defaultSlot, setDefaultSlot] = useState<HTMLDivElement | null>(null);
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null);
  const narrow = useMediaQuery(NARROW_QUERY);

  const compact = narrow && searchSlot !== null;
  const activeSlot = compact ? searchSlot : defaultSlot;

  useLayoutEffect(() => {
    if (container !== null && activeSlot !== null) activeSlot.appendChild(container);
  }, [container, activeSlot]);

  const value = useMemo(() => ({ setDefaultSlot, setSearchSlot }), []);

  return (
    <AccountHostContext.Provider value={value}>
      {children}
      {container !== null && createPortal(<UserMenu compact={compact} />, container)}
    </AccountHostContext.Provider>
  );
}

export function DefaultAccountSlot({ className }: { className: string }) {
  const { setDefaultSlot } = useAccountHost();
  return <div ref={setDefaultSlot} className={className} />;
}
