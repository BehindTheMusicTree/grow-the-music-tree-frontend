# Map and tree URL contract

The URL is the source of truth for both views. Two rules:

- **Entity params** (`genre`, `artist`, `song`) travel between the tree `/` and the map `/map`
  (`viewSwitchHref` in `src/lib/searchHrefs.ts`).
- **View-state params** (`at`, `region`, `view`, `zoom`, `layout`, `path`, `size`, `about`) never leave their page.
  `updateUrlQuery` takes the writer's rendered pathname and drops a write whose page has been left, so a late
  camera or viewport report cannot land on the other view.

Tree view-state params (`view`, `zoom`, `layout`, `path`) and the World subtree choice stay out of Map URLs. They are
remembered in app state (`ViewStateProvider`), and the Tree link from the map (`viewSwitchHref`, `/` target only)
restores them; `path` only when the Map returns with the genre it leads to.
A Tree URL that is opened directly, or a Map reached without a Tree visit, starts from the default framing.

The Map camera (`at`) is also kept out of the Tree URL, and stays on Map URLs. The Map remembers its last settled camera in
app state (`ViewStateProvider`), with the `genre`, `artist` and `song` it was taken with. The Map link from the Tree
(`viewSwitchHref`, `/map` target only) restores that camera only when the Tree carries the same entities; any other
selection gets the Map's normal framing. Why it stays in app state: `at` on a Tree URL would break the Tree's rule above and
the e2e invariant, and the entity-only share button should not include a view. A copied address bar of a Map URL keeps
`at`, so a copied link opens at that camera. Like the Tree's memory, it is not persisted across reloads or tabs.

`?artist=&genre=` is a valid state; hand-edited URLs may carry several entities. The in-app setters below clear the
entities they outrank, and each view shows one panel.

## Map `/map`

The Map navigation control links to `/map` from other pages. On `/map`, it becomes a button that toggles night
shading without navigating, changing the camera or selection, or adding history entries. There is no separate moon
button. Night shading starts disabled and persists across tree/map navigation during the current app session.
When enabled, the Music Map mark's right half is shaded along an axis tilted 23.44° clockwise from vertical (bottom left
to top right). The left half keeps its normal appearance. The button exposes its state through `aria-pressed`.

The map reads grow-api's dated region graph (version 2 only) and derives one year from it in the browser: the current
year, held within the snapshot's `minYear`..`maxYear`. It shows the countries, administrative units, cities, and cultural
zones active that year. An inactive region is not drawn, selectable, or offered in place search. A direct `region` link
to an inactive region is treated like an unavailable one: the map removes that parameter without changing the other
selections or camera.

Written by `useRegionMapUrlState`.

| Param | Meaning | Crosses views | History | Setting it clears | In share links |
|---|---|---|---|---|---|
| `genre` | Genre UUID, opens the genre panel | yes | push | `song` | yes |
| `artist` | Artist UUID, opens the entity panel | yes | push | `genre`, `song` | yes |
| `song` | Song UUID, opens the entity panel | yes | push | `genre`, `artist` | yes |
| `region` | Wikidata ID of the selected region | no | push | `artist`, `song` | no |
| `at` | Camera `lng,lat,zoom` | no | replace | nothing | no |

Panel precedence when several are present: genre, then song or artist, then region. The tab title follows the displayed
panel, so with a genre open it is not named after a hidden artist or song.

## Tree `/`

Written by `useGenreTreeUrlState` and `GenreTreePage`.

| Param | Meaning | Crosses views | History | Setting it clears | In share links |
|---|---|---|---|---|---|
| `genre` | Genre UUID | yes | push | `about`, `song`, `path` | yes |
| `artist` | Artist UUID (filters the tree) | yes | push | `genre`, `about`, `song`, `path` | yes |
| `song` | Song UUID | yes | push | `genre`, `artist`, `about`, `path` | yes |
| `view` | Viewport `x,y,zoom` | no | replace | nothing | no |
| `zoom` | Focused node: a genre UUID in the merged layout, an occurrence in the repeated one (playlist UUIDs are not accepted) | no | push (replace when rejected) | `view` | no |
| `layout` | `merged` draws each genre once; default (absent) repeats a genre under each parent | no | push | `path`, `view`; `zoom` is renamed for the new layout or cleared | no |
| `path` | The selected placement of `genre`: its genre UUIDs from the root, joined by `.` | no | replace | nothing | no |
| `size` | Node size metric, `views` or default `songs` | no | replace | nothing | no |
| `about` | About panel | no | push (close) | nothing | no |

A malformed `view` is dropped with replace. Once the tree has loaded, a `path` that does not lead from a root to
`genre` through the tree's edges is dropped with replace. A genre UUID in `zoom` still resolves in the repeated layout
when the genre has a single place.

## First load of About URLs

On a direct load of `/?about` or `/map?about`, the first HTML shows all three tabs with Tree or Map selected, and About unselected. The prerendered shell knows the path but not the query string. Once hydration reads the URL, About alone becomes selected. This temporary mismatch is accepted to keep `/` and `/map` prerendered: reading the query on the server would render both routes per request, including visits without `about`, and could raise time to first byte and origin load.

## Tab title

`useEntityDocumentTitle` titles the tab after the open song (`Title — Artists`) or artist, re-applies it if Next's
layout `<title>` overwrites it after a navigation, and restores the app name when the entity closes. The genre tree
and the map apply it only when no genre is selected, since the genre panel is the one displayed.

The Tree navigation icon is colored on `/` and white elsewhere, on a black background. The Map control uses the white Music Map mark outside `/map` and the full-color mark on `/map`.
