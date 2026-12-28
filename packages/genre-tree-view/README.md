# genre-tree-view

`@behindthemusictree/genre-tree-view` — a reusable, presentational D3-based tree visualization
component for React, usable without the app's contexts, data hooks or domain types.

## Package

A private package of the `grow-the-music-tree-frontend` workspace, consumed as `workspace:*` (ISC
license). It is no longer published to npm.

```tsx
import { GenreTreeWheelRadialPopCore, type GenreTreeNode } from "@behindthemusictree/genre-tree-view";
import "@behindthemusictree/genre-tree-view/styles.css";

const nodes: GenreTreeNode[] = [
  { id: "pop", parentId: null, name: "Mainstream Pop", itemCount: 3 },
  { id: "root", parentId: null, name: "Rock", itemCount: 5, actionable: false },
  { id: "punk", parentId: "root", name: "Punk", itemCount: 5 },
];

<GenreTreeWheelRadialPopCore nodes={nodes} onPlayPause={(id) => play(id)} />;
```

`itemCount` is a **subtree total**: the node's own items plus all its descendants'. A parent must
already include its children's counts (above, Rock holds Punk's 5); the library displays and sizes
by the value as given and never sums descendants itself.

The component is purely presentational: it takes a flat `GenreTreeNode[]` and callback props
(`onPlayPause`, `onAddChild`, `onRenameRequest`, `onDeleteRequest`, `onReparentRequest`,
`onReparent`, plus `additionalActions` for any extra per-node actions). All data fetching,
mutations, and popups/dialogs are the consumer's responsibility.

### Components

- **`GenreTreeWheelRadialPopCore`** — all root genres around a full circle, each root's core branches
  growing outward and its pop branches inward, around the required "Mainstream Pop" root at the
  center; clicking a chip re-lays-out the ring so that root lands on the right. It fills its parent,
  which must have a fixed size (`DEFAULT_FRAME_WIDTH` × `DEFAULT_FRAME_HEIGHT` is a suggestion).
- **`GenreTreeMergedRadial`** — each genre drawn once, with a link to every parent; it takes
  `GenreGraphNode[]` and `GenreGraphLink[]` instead of `GenreTreeNode[]`.
- **`GenreTreeViewSkeleton`** — the loading placeholder of `GenreTreeWheelRadialPopCore`.

### Styling hooks

- `--gtv-breadcrumb-top` (default `0.75rem`) sets the top offset of the zoom breadcrumb. Set it on
  an ancestor when the host floats its own controls over the top edge, for example
  `style={{ "--gtv-breadcrumb-top": "4rem" } as CSSProperties}` on the container of the tree.
- `renderBreadcrumb` on the pop-core wheel places the zoom breadcrumb in the host's own layout: it receives the
  unpositioned trail and returns the node to render (or `null` to hide it). Zoomed on a genre with several
  parents, the trail is a branching diagram of every path, with the `gtv-branching-breadcrumb` class; a plain
  wheel and a drag over it scroll the diagram instead of moving the tree.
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

From the repository root:

```bash
pnpm install
pnpm --filter genre-tree-view-playground dev
```

`apps/genre-tree-view-playground` is a small Vite app for manually exercising the component against
mock data. See [`ARCHITECTURE.md`](ARCHITECTURE.md) for how the package is put together.
