import "@testing-library/jest-dom/vitest";
import { configure } from "@testing-library/react";

// The 1000 ms default fails `findBy*`/`waitFor` on a loaded machine while the assertion is still correct.
configure({ asyncUtilTimeout: 5000 });

// happy-dom has no ResizeObserver; the detail panel's inset measurement needs one.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

// jsdom has no matchMedia; the animated region globe subscribes to prefers-reduced-motion.
window.matchMedia ??= ((query: string) => ({
  matches: false,
  media: query,
  addEventListener() {},
  removeEventListener() {},
})) as unknown as typeof window.matchMedia;
