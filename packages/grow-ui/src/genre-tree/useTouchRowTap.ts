"use client";

import { useRef, type MouseEvent, type PointerEvent } from "react";

// Controls inside a row keep their own click; a link inside the title plays instead of navigating.
const OWN_CONTROL = "button, input, select, textarea, label, [role=button], .track-position-play-pause, [data-row-tap-ignore]";

/**
 * Plays a row on a touch tap. Touch has no hover to reveal a play control, so the whole row acts as one.
 * The pointer type is recorded on pointerdown because the click event does not carry it.
 */
export function useTouchRowTap(onTap: (() => void) | null) {
  const lastPointerWasTouch = useRef(false);

  return {
    onPointerDown: (event: PointerEvent) => {
      lastPointerWasTouch.current = event.pointerType === "touch";
    },
    // A cancelled touch (scroll, system gesture) emits no click, so its flag must not leak into the next click.
    onPointerCancel: () => {
      lastPointerWasTouch.current = false;
    },
    onClickCapture: (event: MouseEvent) => {
      const wasTouch = lastPointerWasTouch.current;
      lastPointerWasTouch.current = false;
      if (!wasTouch || onTap === null || !(event.target instanceof Element)) return;
      if (event.target.closest(OWN_CONTROL)) return;

      const link = event.target.closest("a");
      if (link && !link.closest("[data-row-tap-title]")) return;
      if (link) event.preventDefault();

      event.stopPropagation();
      onTap();
    },
  };
}
