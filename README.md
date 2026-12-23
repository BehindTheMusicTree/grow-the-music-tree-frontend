# genre-tree-view

[![npm version](https://img.shields.io/github/package-json/v/BehindTheMusicTree/genre-tree-view?filename=packages%2Fgenre-tree-view%2Fpackage.json&label=version)](https://github.com/BehindTheMusicTree/genre-tree-view/pkgs/npm/genre-tree-view)

`@behindthemusictree/genre-tree-view` — a reusable, presentational D3-based tree visualization
component for React. Extracted from `grow-the-music-tree-frontend` so any BehindTheMusicTree app
can render an interactive genre/hierarchy tree without depending on that app's contexts, data
hooks, or domain types.

## Package

See [`packages/genre-tree-view`](packages/genre-tree-view). Published to npm as
`@behindthemusictree/genre-tree-view` (ISC license).

```tsx
import { GenreTree, type GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import "@behindthemusictree/genre-tree-view/styles.css";

const nodes: GenreTreeNode[] = [
  { id: "root", parentId: null, name: "Rock", itemCount: 5, actionable: false },
  { id: "punk", parentId: "root", name: "Punk", itemCount: 5 },
];

<GenreTree nodes={nodes} onPlayPause={(id) => play(id)} />;
```

`itemCount` is a **subtree total**: the node's own items plus all its descendants'. A parent must
already include its children's counts (above, Rock holds Punk's 5); the library displays and sizes
by the value as given and never sums descendants itself.

The component is purely presentational: it takes a flat `GenreTreeNode[]` and callback props
(`onPlayPause`, `onAddChild`, `onRenameRequest`, `onDeleteRequest`, `onReparentRequest`,
`onReparent`, plus `additionalActions` for any extra per-node actions). All data fetching,
mutations, and popups/dialogs are the consumer's responsibility.

### Components

Four components are exported, all built on the same tree-building/layout pipeline:

- **`GenreTree`** — one connected hierarchy as an interactive, pannable/zoomable D3/SVG tree.
- **`GenreTreeWheel`** — distributes all root genres around a wheel hugging the bottom of its
  container; clicking a chip swaps in that root's subtree growing upward from the top-center.
- **`GenreTreeWheelRight`** — same idea, hugging the left edge; clicking a chip swaps in that
  root's subtree growing rightward from the right-center.
- **`GenreTreeWheelRadial`** — all root genres around a full circle, with up to 4 roots developed
  as full subtrees simultaneously (one per cardinal direction); clicking a chip re-lays-out the
  ring so that root lands on the right.

```tsx
import { GenreTreeWheel, type GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import "@behindthemusictree/genre-tree-view/styles.css";

<GenreTreeWheel nodes={nodes} onRootSelect={(rootId) => console.log(rootId)} />;
```

### Styling hooks

- `--gtv-breadcrumb-top` (default `0.75rem`) sets the top offset of the zoom breadcrumb. Set it on
  an ancestor when the host floats its own controls over the top edge, for example
  `style={{ "--gtv-breadcrumb-top": "4rem" } as CSSProperties}` on the container of the tree.
- `renderBreadcrumb` on the pop-core wheel places the zoom breadcrumb in the host's own layout: it receives the
  unpositioned trail and returns the node to render (or `null` to hide it).
- `breadcrumbHomeIcon` on the pop-core wheel replaces the house in the breadcrumb's root crumb with a
  decorative (`aria-hidden`), host-sized icon.

### Testing in a DOM emulator

The pan/zoom stage and the radial screen labels hold a Web Animation with
`duration: Infinity` (see `ARCHITECTURE.md`, Gesture hit testing). Browsers accept that value, and the
Web Animations spec allows it. jsdom has no `Element.animate`, so the library skips that path
there. happy-dom 21 does two things the spec does not:

- it throws `Invalid animation timing options` for an infinite duration;
- it reports the `AbortError` from a cancelled animation as an unhandled rejection.

This is tracked in [capricorn86/happy-dom#2655](https://github.com/capricorn86/happy-dom/issues/2655).
Until it is fixed, add this to the Vitest setup file of a happy-dom test suite:

```ts
const nativeAnimate = Element.prototype.animate;
Element.prototype.animate = function animate(keyframes, options) {
  const timing =
    typeof options === "object" && options?.duration === Infinity
      ? { ...options, duration: Number.MAX_SAFE_INTEGER }
      : options;
  const animation = nativeAnimate.call(this, keyframes, timing);
  animation.finished.catch(() => {});
  return animation;
};
```

## Development

```bash
pnpm install
pnpm dev     # builds the package in watch mode + runs apps/playground
```

`apps/playground` is a small Vite app for manually exercising the component against mock data —
not published.

## Contributing

Branching model, PR flow, and coverage requirements are documented in
[`CONTRIBUTING.md`](CONTRIBUTING.md). See [`ARCHITECTURE.md`](ARCHITECTURE.md) for how the
package is put together.

## Release

Release-please prepares release PRs from Conventional Commit titles merged to
`main`. CI tags the version and publishes to npm after the release PR merges.
See [the release workflow](CONTRIBUTING.md#branching-and-releases).
