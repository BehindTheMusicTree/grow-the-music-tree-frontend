"use client";

import { createContext, useContext, useLayoutEffect, useMemo, useState, type ReactNode } from "react";
import { createPortal } from "react-dom";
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
 *
 * The container and the viewport are read after mount: server HTML has no trigger, so hydration matches it, and a
 * layout effect applies the viewport before the first paint.
 */
export function AccountHost({ children }: { children: ReactNode }) {
  const [container, setContainer] = useState<HTMLDivElement | null>(null);
  const [defaultSlot, setDefaultSlot] = useState<HTMLDivElement | null>(null);
  const [searchSlot, setSearchSlot] = useState<HTMLDivElement | null>(null);
  const [narrow, setNarrow] = useState(false);

  useLayoutEffect(() => {
    const media = window.matchMedia(NARROW_QUERY);
    setNarrow(media.matches);
    const listener = (event: MediaQueryListEvent) => setNarrow(event.matches);
    media.addEventListener("change", listener);
    setContainer(document.createElement("div"));
    return () => media.removeEventListener("change", listener);
  }, []);

  const compact = narrow && searchSlot !== null;
  const activeSlot = compact ? searchSlot : defaultSlot;

  useLayoutEffect(() => {
    if (container === null || activeSlot === null) return;
    // Moving a node drops the focus of anything inside it; a keyboard user keeps their place in the menu.
    const focused = document.activeElement;
    const keepsFocus = focused instanceof HTMLElement && container.contains(focused);
    activeSlot.appendChild(container);
    if (keepsFocus) focused.focus({ preventScroll: true });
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
