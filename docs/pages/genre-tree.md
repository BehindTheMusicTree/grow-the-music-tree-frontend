# TheMusicTree

Route: `/`
Access: public, read-only (editable when signed in as admin at `/admin`)

## Table of Contents

- [Purpose](#purpose)
- [Data](#data)
- [Environment Variables](#environment-variables)
- [Static Generation](#static-generation)
- [Notes](#notes)

## Purpose

Provides a public, read-only, interactive visualization of the shared music genre taxonomy using D3.js. Displays the genre tree that the project maintains, allowing exploration of genre relationships and classifications.

## Data

- Genre tree data from the shared taxonomy
- Genre classifications and relationships
- Uses hooks: `useListFullGenrePlaylists`

## Environment Variables

- `NEXT_PUBLIC_BACKEND_BASE_URL` - Required for API calls

## Static Generation

The route prerenders its shell, but its data is fetched on the client and updates in real time. On a direct About URL the first HTML may select Tree before hydration corrects it; see [First load of About URLs](map.md#first-load-of-about-urls).

## Notes

- Public access allows non-authenticated users to explore the genre taxonomy
- Features interactive tree visualization, read-only (no write-action UI) unless signed in as admin
- The genre detail panel shows the genre's Wikimedia Commons image above its summary, with author and license credit; nothing is shown for genres without one (needs the grow API's genre `image` field)
- Also the logo / home link

See [Genre selection](genre-selection.md) for the entity UUID URL contract shared with the map.

## Mobile landscape layout

On touch screens in landscape with a viewport height of at most 500px, Tree, Map and About occupy the left half of the footer, including above the 768px width breakpoint. Detail panels are bottom sheets of the same half-width above the footer, resized only by their drag handle. These panels offer the same action buttons as in portrait, in the same place and size. Portrait retains the full-width mobile footer. Mouse-driven desktop layouts retain floating navigation controls.

The mobile player takes the right half:

| State | Player presentation | Place |
| --- | --- | --- |
| no song played yet, or player closed | `idle` | greyed controls (previous, play, next, then "No song playing") in the right half of the footer |
| playing, loading, between two songs | `side` | full-height right half; the content keeps the left half |
| paused, end of the list | `mini` | right half of the footer; the content takes the full width |

While `side` shows, the compact detail panel spans the content area and covers its bottom. `Player` then publishes `--mobile-player-w` (the content area ends there) and `--phone-sheet-edge: bottom`.

The app declares the occupied edge with `--detail-panel-obscured-edge` in the landscape rules: `left`, or `bottom` while `side` shows. The shared `useObscuredInset` hook and the map use that edge for framing. The tree calls `measureOpenPanelInset` at centering time for the area the panel will cover once open, so it centers a selected node correctly on the first tap with the panel closed and on a genre opened by URL. The `--detail-panel-obscured-edge` contract is provided by `@behindthemusictree/ui` 0.26.0 and later; `measureOpenPanelInset` needs 0.42.0 or later.
