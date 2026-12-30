"use client";

import { useRef, useState, type ReactNode } from "react";
import { SearchCombobox } from "@behindthemusictree/ui";

import { SEARCH_FAILED_STATUS, type SearchGroup } from "./SearchGroup";

const RETRY_KEY = "retry";
const resultKey = (key: string) => `result:${key}`;

export type SearchBoxProps = {
  /** Accessible name of the input and the list. */
  label: string;
  placeholder?: string;
  value: string;
  onValueChange: (value: string) => void;
  groups: SearchGroup[];
  /** Called after the group item is picked and the list closed. */
  onPicked?: (groupKey: string, itemKey: string) => void;
  /** Shows the clear button when set. */
  onClear?: () => void;
  clearLabel?: string;
  /** An action left of the text, e.g. a Previous button. */
  leading?: ReactNode;
  trailingAction?: ReactNode;
  trailingActionBreakpoint?: "sm" | "md";
  className?: string;
  /** Called when the input gains focus, e.g. to load an index lazily. */
  onFocus?: () => void;
};

/** A search pill over any number of result groups; picking an item calls that item's `onSelect`. */
export default function SearchBox({
  label,
  placeholder,
  value,
  onValueChange,
  groups,
  onPicked,
  onClear,
  clearLabel,
  leading,
  trailingAction,
  trailingActionBreakpoint,
  className,
  onFocus,
}: SearchBoxProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const loading = groups.some((group) => group.loading);
  const status = groups
    .map((group) => group.status)
    .filter(Boolean)
    .join(". ");

  const handlePick = (groupKey: string, itemKey: string) => {
    const group = groups.find((candidate) => candidate.key === groupKey);
    if (itemKey === RETRY_KEY) {
      group?.onRetry?.();
      return;
    }
    const item = group?.items.find((candidate) => resultKey(candidate.key) === itemKey);
    if (!item) return;
    setOpen(false);
    // The combobox keeps focus during option presses; release it to dismiss the soft keyboard.
    if (window.matchMedia("(pointer: coarse)").matches) {
      const input = rootRef.current?.ownerDocument.activeElement;
      if (input instanceof HTMLInputElement && input.role === "combobox" && rootRef.current?.contains(input)) {
        input.blur();
      }
    }
    item.onSelect();
    onPicked?.(groupKey, item.key);
  };

  return (
    <div ref={rootRef} className={className} onFocusCapture={onFocus}>
      <SearchCombobox
        ariaLabel={label}
        listLabel={`${label} results`}
        value={value}
        placeholder={placeholder ?? `${label}…`}
        groups={groups.map((group) => ({
          key: group.key,
          label: group.label,
          options: [
            ...group.items.map((item) => ({ key: resultKey(item.key), content: item.content })),
            ...(group.onRetry ? [{
              key: RETRY_KEY,
              content: <span>{SEARCH_FAILED_STATUS} · <span className="underline">Retry</span></span>,
            }] : []),
          ],
        }))}
        open={open}
        onOpenChange={setOpen}
        onValueChange={onValueChange}
        onPick={handlePick}
        status={status}
        loading={loading}
        onClear={onClear}
        clearLabel={clearLabel}
        leading={leading}
        trailingAction={trailingAction}
        trailingActionBreakpoint={trailingActionBreakpoint}
        inputClassName="focus-visible:ring-0"
      />
    </div>
  );
}
