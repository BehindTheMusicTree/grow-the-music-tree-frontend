# app-kit-ui

`@behindthemusictree/app-kit-ui` — the styled BehindTheMusicTree components (popups, OAuth callback
screen, genre tree) built on the headless `@behindthemusictree/app-kit`. It is a private workspace package consumed from
source by the Grow and playground apps; it is not published. Those apps use its BTMT look; compose your
own UI on app-kit's hooks to get a different one.

## Subpaths

```tsx
import { BasePopup, AuthPopup, NetworkErrorPopup, TrackUploadPopup } from "@behindthemusictree/app-kit-ui/popup";
import { AuthCallbackHandler } from "@behindthemusictree/app-kit-ui/auth";
import { GenreTreeView, TrackListSidebar, TrackItem, Rating } from "@behindthemusictree/app-kit-ui/genre-tree";
import "@behindthemusictree/app-kit-ui/genre-tree/styles.css";
```

## Peers

`@behindthemusictree/app-kit` (one copy only, so the Session/Player/Popup contexts are shared),
`@behindthemusictree/ui`, `@tanstack/react-query`, `next`, `react`, `react-dom`. Tailwind must
scan this package's `src/**`.

## Theme contract

Colors come from CSS variables, defined by `@behindthemusictree/brand` (`tokens/theme.css`) or by
your own stylesheet:

| Token | Used for |
| --- | --- |
| `--color-primary`, `--color-primary-hover` | Primary actions |
| `--color-text` | Body text |
| `--color-neutral-100` … `--color-neutral-700` (100, 200, 300, 500, 600, 700) | Surfaces, borders, muted text |
| `--color-red-500`, `--color-red-600`, `--color-red-700` | Errors |
| `--color-green-500` | Playing state |
| `--color-blue-500` | Links and highlights |

Third-party brand colors (Spotify, Google) stay literal.

`PlayerPanel` also reads the layout tokens `--layout-gutter`, `--layout-band-top`, `--layout-right-w` and `--layout-detail-panel-w` from the same stylesheet.

`GenreTreeView` with `placement="regions"` sets `--layout-left-w` to `0px` on the document while its info panel is hidden, so the stylesheet can widen the center column.

## Extension points

- `GenreTreeView` takes `className` on its root (no outer margin by default) and
  `showDisplayOptions` (default `true`) to hide the "Tree display options" group.
- Render props (`renderArtistLink`, `renderPlaceLink`, `renderSummary`, `renderTracksToolbar`, …) replace pieces of
  the genre detail panel.

- Host overlay panels accept an optional `cover` React node, displayed full width behind
  the floating search field from `md`; below `md` it sits under the panel header. Keep photo credits in `content`. Artist and genre panels
  use their overview image as the cover and retain its credits in the body.

Detail-panel covers require `@behindthemusictree/ui` ^0.30.0. Its brand peer requires
`@behindthemusictree/brand` ^12.13.0 when the brand stylesheet is used.
