import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";
import { beforeEach, vi } from "vitest";

// The 1000 ms default fails `findBy*`/`waitFor` on a loaded machine while the assertion is still correct.
configure({ asyncUtilTimeout: 5000 });

// Unit/component tests run without React Strict Mode (single render, deterministic counts).
// See docs/testing.md § React Strict Mode.

// genre-tree-view holds a compositor animation with `duration: Infinity`, which browsers accept but happy-dom rejects.
// Server-code tests run in the node environment, without a DOM.
if (typeof Element !== "undefined") {
  const nativeAnimate = Element.prototype.animate;
  Element.prototype.animate = function animate(keyframes, options) {
    const timing = typeof options === "object" && options?.duration === Infinity ? { ...options, duration: Number.MAX_SAFE_INTEGER } : options;
    const animation = nativeAnimate.call(this, keyframes, timing);
    // happy-dom rejects `finished` when the animation is cancelled, and nothing awaits it here.
    animation.finished.catch(() => {});
    return animation;
  };
}

beforeEach(() => {
  // Node's experimental global localStorage shadows happy-dom's and is undefined without --localstorage-file.
  const store = new Map<string, string>();
  vi.stubGlobal("localStorage", {
    getItem: (key: string) => store.get(key) ?? null,
    setItem: (key: string, value: string) => store.set(key, value),
    removeItem: (key: string) => store.delete(key),
  });
  // happy-dom under Vitest 4 exposes no window.confirm, so vi.spyOn(window, "confirm") has nothing to wrap.
  vi.stubGlobal("confirm", () => false);
});
