# Changelog

All notable changes to this project will be documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.0.0/),
and this project adheres to [Semantic Versioning](https://semver.org/spec/v2.0.0.html). See [docs/SEMVER_GUIDE.md](docs/SEMVER_GUIDE.md) for when to bump MAJOR, MINOR, or PATCH.

## Table of Contents

- [Unreleased](#unreleased)
- [3.22.1 - 2026-11-25](#3221---2026-11-25)
- [3.22.0 - 2026-11-03](#3220---2026-11-03)
- [3.21.0 - 2026-11-01](#3210---2026-11-01)
- [3.20.0 - 2026-10-29](#3200---2026-10-29)
- [3.19.0 - 2026-10-29](#3190---2026-10-29)
- [3.17.1 - 2026-10-26](#3171---2026-10-26)
- [3.17.0 - 2026-10-26](#3170---2026-10-26)
- [3.16.0 - 2026-10-26](#3160---2026-10-26)
- [3.15.1 - 2026-10-26](#3151---2026-10-26)
- [3.15.0 - 2026-10-22](#3150---2026-10-22)
- [3.12.0 - 2026-10-20](#3120---2026-10-20)
- [3.11.0 - 2026-10-19](#3110---2026-10-19)
- [3.10.0 - 2026-10-19](#3100---2026-10-19)
- [3.2.0 - 2026-09-28](#320---2026-09-28)
- [3.1.0 - 2026-09-28](#310---2026-09-28)
- [3.0.2 - 2026-09-28](#302---2026-09-28)
- [3.0.0 - 2026-09-27](#300---2026-09-27)
- [2.6.0 - 2026-09-24](#260---2026-09-24)
- [2.5.0 - 2026-08-28](#250---2026-08-28)
- [2.4.0 - 2026-08-27](#240---2026-08-27)
- [2.3.0 - 2026-08-18](#230---2026-08-18)
- [2.2.0 - 2026-08-14](#220---2026-08-14)
- [1.5.0 - 2026-04-05](#150---2026-04-05)
- [1.4.6 - 2026-03-28](#146---2026-03-28)
- [1.4.5 - 2026-03-28](#145---2026-03-28)
- [1.4.4 - 2026-03-28](#144---2026-03-28)
- [1.4.3 - 2026-03-28](#143---2026-03-28)
- [1.3.0 - 2025-03-08](#130---2025-03-08)
- [1.2.3 - 2025-02-23](#123---2025-02-23)
- [1.2.2 - 2025-02-21](#122---2025-02-21)
- [1.2.1 - 2025-02-20](#121---2025-02-20)
- [1.2.0 - 2025-02-20](#120---2025-02-20)
- [1.1.0 - 2025-02-15](#110---2025-02-15)
- [1.0.0 - 2025-02-12](#100---2025-02-12)
- [0.2.0 - 2025-02-06](#020---2025-02-06)

## [Unreleased]

### Added

- The region map rendering is a private workspace package, `@behindthemusictree/region-map`, with an offline playground and browser check. No visible change in the app (#949).
- Admin page listing the source differences of the place registry, filtered by field and source, with the date and count of the last report (#1090).
- Curation shows the genre origins list under Géohistoire, with a titled place column (#1010).
- Curation admin: a pending genre creation can be cancelled from its genre addition entry, in place of "Delete", which Grow refuses for it. The action follows the entry's `pendingGenreCreation` flag (Grow API client `19.0.0-next.19`) (#1039).
- The region map credits its geographic data: the OpenStreetMap and geoBoundaries credit shows when the map opens, and About lists every source and license with the ODbL data download (#533).
- About explains, in a section that opens on demand, where the data is heading: curation through the pipeline and the canonical registries, then publication of the tree and the map.
- The genre tree shows every classification path of a genre instead of one preferred parent: a genre is drawn under each of its parents, its panel lists its placements, and `?path=` keeps the chosen one. A merged layout (`?layout=merged`) draws each genre once, linked to all its parents (#830).

### Changed

- Genre panels and wheel playback include songs from both global and regional subgenres by default. The separate Global and Regional play buttons remain available (#1089).
- Update `@behindthemusictree/grow-api` to `19.0.0-next.32`, which adds the `song_origins` and `combined_genre_targets` curation lists.
- Update `@behindthemusictree/grow-api` to `19.0.0-next.33`, which retires the genre display placement fields: genre tree, detail and search code no longer reads them, and `grow-core` now requires at least that version (#1109).
- Pin `@behindthemusictree/grow-api` to `19.0.0-next.37` to match staging's region outline and genre song selection contracts.
- Admin parent changes now say that the tree changes after the next graph import, and the published parent can be picked again to cancel a pending move.
- Zoomed on a genre with several parents, the wheel's breadcrumb shows every path to it in one branching diagram, each genre clickable (#992, #758).
- Genre panel: Ancestors draws genres with the same round markers as Family, the selected genre keeping its icon, and links them with smooth curves; Family centers the selected genre on its relatives, by at most 120px.
- Grow API client `19.0.0-next.26`, which drops the retired playlist fields; `grow-core` now requires at least that version (#1095).
- Grow API client `19.0.0-next.27`, which drops the refused `POST /v1/genres/` route, so staging accepts the deploy again (#1101).
- Grow API client `19.0.0-next.30`: curation gains the cultural identity periods, places and languages lists under Geohistory, so staging accepts the deploy again (#1100, #1110).
- A genre selection loads 30 songs first (then 100 per page), so genres with few playable songs open sooner; track lists load the next page a few rows before the end, also after being collapsed and reopened (#1088).
- Contributing guide: the staging contract check is advisory on PRs, and a refused staging deploy is rerun by hand.
- Genre panel: playable songs are listed first, then the others (#1077).
- Map labels: a tileset label can ask to sit above or below its point, so France and metropolitan France show together, each selecting its own region.
- Tree browser checks cover labels during a drag that reverses with the pointer down and during a zoom-out in progress (#986).
- Unfolding World opens faster: genre colors are computed once per parent instead of once per descendant (#1069).
- New issues are no longer given a `priority:` label guessed from words in their text; priority is the organization's `Priority` issue field.
- Tests pin how the API's 400, 401 and 403 errors are handled in the browser: not retried, not reported as server faults (#1041).
- Browser journeys: selecting each occurrence of a genre with two parents in the wheel, on wide and narrow screens (#995).
- `AGENTS.md`: all UI text is English and dates use `en-GB` (#1055).
- Curation: every list has a title and a group instead of falling under "Non classées" (#1049). Links to the lists merged into genre additions (global parents, regional overviews, local identities) open that list (#645).
- The whole interface is in English, admin pages included (list titles and columns, forms, run stages, messages); dates use the `en-GB` format.
- A genre with several parents, a regional genre or a genre under a non-classification parent can no longer be moved from the app, and parent chips no longer show the overview globe (#830).
- Grow API client `19.0.0-next.18`: the genre graph gives typed edges and classification parents and root; the app no longer reads the deprecated placement fields (#830).
- Genre wheel: a genre with several pop children can be zoomed into (it becomes a label-only center), and Mainstream Pop draws its pop children (#830).
- `GenreNodeFamily` takes `parentNodes` and draws several parents as a row above the node (#830).
- `genre-tree-view` adds `GenreTreeMergedRadial`, a radial layout that draws each genre once with a link to every parent (#830).
- Grow API client `19.0.0-next.11`: the genre graph contract gains the optional `countries` of an overview place (#1007).
- Grow API client `19.0.0-next.12`: accept `genre_origins` in curation exports.
- Editing a genre alias offers only the targets the API accepts, with their tree, and fills the genre name from the pick (#1018).
- A genre alias review alert opens its entry in the editor and shows how many songs the tag covers (#1019).
- Grow API client `19.0.0-next.13`: genre graph ids can be `LOCAL:` ids of up to 255 characters; only Wikidata QIDs link to Wikidata (#967).
- Grow API client `19.0.0-next.14`: genres no longer carry `hasNameConflict` (#1024).
- Grow API client `19.0.0-next.17`: creating a genre now records it in the curation, so it appears after the next graph import; the popup confirms it and can cancel it (#967).
- `AGENTS.md`: checks an agent cannot do locally, typically those that need a Google session, go to one shared issue labelled `non-local-checks` (#1051).
- Grow API client `19.0.0-next.23`: in the curation lists `entity_additions` and `entity_period_splits`, the `entity_kind` value `admin_unit` is now `subdivision` (#1087).

### Removed

- The tree views Grow does not use (`GenreTree`, `GenreTreeWheel`, `GenreTreeWheelRight`, `GenreTreeWheelRadial`, their skeleton `GenreTreeSkeleton` and `TreeOrientation`) from `genre-tree-view` and `grow-ui`, with the code and styles only they used and their playground tabs; `GenreTreeWheelRadialPopCore` and `GenreTreeMergedRadial` are unchanged ([#987](https://github.com/BehindTheMusicTree/grow-the-music-tree-frontend/issues/987)).
- The "Add root" button of the genre tree and the `showAddRoot` prop of grow-ui: a genre is now created under a parent (#967).

- Dead auth code left from the removed Spotify/Google login: the grow-core `auth` module (`SessionProvider` included) and grow-ui `auth` subpath, the auth and connectivity error popups, the `requiresAuth` request argument, the `SESSION_REQUIRED` error code and popup types. Admin sign-in (`next-auth`) is unchanged.
- Curation: the regional overview flag is no longer offered when adding or editing a genre addition, as Grow refuses new manual overviews; stored ones show it checked and read-only (#983).
- Genre curation: the "Alias of…" action, removed from the Grow API (#967).
- **Breaking:** the genre name review page (`/admin/genre-review`) and its links in the admin page, admin navigation and account menu (#1024).
- **Breaking:** the genre playlist API of grow-core (endpoints, query keys, schemas, `useGenrePlaylist`, `useArtistGenreCounts` and the playlist playback of `TrackListContext`): a genre plays, pages and counts through its UUID and the genre song selection. No playlist field is read from API responses, so this version must be deployed before Grow removes them ([#763](https://github.com/BehindTheMusicTree/grow-the-music-tree-frontend/issues/763)).

### Fixed

- Region map: a split region keeps its colour where none of its subdivisions is drawn, once the tileset publishes `region_remainders` (BehindTheMusicTree/the-music-tree-pipelines#1463).
- Selecting a search result on a phone dismisses the on-screen keyboard (#1122).
- `Android / missing tiles` no longer fails on the single missing tile Chrome sporadically counts on an unchanged tree: it replays three gestures and tolerates one first-pass tile (#1120).
- A refused "Make pop" / "Make core" change now shows its reason in the genre panel instead of failing silently.
- Search shows a retry option inside each failed result group without clearing the query or other results (#1108).
- Search clears matches from the previous query as soon as the text changes (#1104).
- Curation history: `item_id` of retired lists is a genre link instead of a raw id (#1079).
- Curation history: style and expression of former `expression_styles` entries are genre links instead of raw ids (#1074).
- Genre panel, Family section: parents, genre and children sit in three fixed columns that start on the same row, so the genre stays in view under a long list of children and several parents are visibly linked to it.
- Curation admin: the genre panel's selection actions stay visible while scrolling the song list (#921).
- Map: the genre panel share link carries only the genre, no longer the sharer's region, camera (`?region=`, `?at=`) or hidden artist and song.
- Admin pages redirect to `/admin` and ask to sign in again when the API refuses the session (401 or 403), instead of showing a load error and reporting it (#1066).
- Genre tree: deep branches of small genres are named where there is room, instead of staying unlabelled because of their depth (#1067).
- Curation admin: every column has an English heading instead of showing its raw name, and a missing one fails the type check (#1061).
- Genre tree: share links no longer carry the sharer's node size choice (`?size=`), nor their viewport or zoom.
- Artist panel songs and the to-refine list: after a failed page or sort request, the sort and pagination controls stay usable next to the error and Retry (#813).
- The song panel history dates use the `en-GB` format (#1058).
- Curation history: the former `child_item_id` and `origin_item_id` columns have a heading (#1059).
- Curation history: snapshots of former lists show their parent as a genre link instead of a bare QID, and their yes/no values are no longer blank (#1054).
- Refused curation edits (such as excluding a genre that a rule still names) show the API's explanation instead of "Invalid input".
- Undoing a song genre assignment with an expired session asks to sign in again instead of showing a generic error (#1013).
- Region map: reduce stutter when new tiles load on phones by grouping regions by fill colour (#947).
- Admin imports: an artists recovery answered by a success response whose body is not JSON is now reported as a contract failure (#1008).
- Writes: a failure with a status the client did not map, such as 409 or 429, now shows a message instead of failing silently; 409 and 429 have their own (#1004).
- A successful response whose body is not JSON now says the server sent an invalid response, and is reported as a contract failure, instead of failing silently or showing the browser's parser message (#1003).
- Admin imports and curation: a pipeline launch or cancel that fails on an expired session or a server error now shows a message, and an artists recovery that fails on an expired session keeps it visible through the redirect to sign-in (#1000).
- Admin writes: curation entry and edge changes, genre and root reviews, and genre creation and deletion that fail because the session expired now say so and ask to sign in again, instead of failing silently (#997).
- Browser journeys: the Map camera tests get a 90 s limit instead of 30 s, and a new one checks that the map controls do not depend on the tileset loading (#904).
- Install: a Node version outside `engines.node` now fails `pnpm install` instead of only warning; `engineStrict` moves to `pnpm-workspace.yaml` and the unread `.npmrc` is removed (#975).
- Curation: location aliases and ISO 3166 QID entries can be added and edited (#722).
- Detail panels: a song that failed to play is greyed out in the genre and artist panels, as in the tracklist (#897).
- Phone landscape: the detail panel header is as compact as in portrait (`@behindthemusictree/ui` `0.45.2`, BehindTheMusicTree/ui#175).
- Curation: entity fields accept a dated period id (`Q123@1918`), as the API does (#945).
- Detail panels: the header buttons of a tinted panel no longer turn almost white when pressed or hovered (`@behindthemusictree/ui` `0.45.1`, BehindTheMusicTree/ui#168).
- Phone landscape, 768px and wider: the detail panel's Close and action buttons are compact circles, as on portrait phones (`@behindthemusictree/ui` `0.45.0`, BehindTheMusicTree/ui#171).
- Phones: the account button no longer covers Close on a full-height tradition sheet (#962).
- Phones: the detail panel no longer offers "Extend panel", which slid under the search field; the sheet is resized by its drag handle (#957).
- Phone landscape: the detail panel offers the same action buttons as in portrait, at every width (#960).
- Genre tree: shrinking the detail panel centers the selected genre again in the visible area (#938).

### Added

- Tree replays: `pnpm android:pr` and the `Android / missing tiles` and `Android / pinch jank` checks run from this repository, a measurement is carried over a branch update that changes nothing the playground builds, and the nightly Android browser gestures run here (#948).
- Genealogy: a search field finds traditions by name; picking one opens its panel and brings it into view on the chart (#962).
- Sentry: unexpected Next.js server errors (render, route handlers, server actions, grow proxy) are reported once, without request data (#739).
- Tooling: `scripts/perf-map.mts --phone` measures region map stutter on a USB-connected Android phone (#935).
- Tooling: the phone mode of `scripts/perf-map.mts` closes its tab on Android and fails a run that is slow while idle (#935).
- Tests: browser journeys cover dragging the phone detail sheet from its body, tapping its actions and scrolling its list at full height (#876).
- Phone landscape: a greyed mini player sits beside the tabs before any playback (#934).
- Phone landscape: the greyed mini player keeps the previous, play and next buttons, disabled, before "No song playing" (#952).
- Phone landscape: "No song playing" is centered between the buttons and the right edge of the greyed mini player (#958).
- Docs: how to check browser error reporting on staging without alerting anyone (#737).
- Docs: who receives production Sentry alerts, how to triage them and how to confirm a fix (#825).
- CI: PRs to `develop` and the staging deployment fail unless the staging grow API serves the contract of the pinned client (#697).
- Depend on `@behindthemusictree/grow-api` `19.0.0-next.9`, which matches the staging API: parent references of the dated region graph lose `startYear` and `endYear`, regions gain a required `kind` (BehindTheMusicTree/grow-the-music-tree-api#933), and `region_parent_overrides` rows of the curation export carry `action` and `reason` instead of `start_year` and `end_year` (BehindTheMusicTree/grow-the-music-tree-api#940). Nothing in Grow read the removed fields (#945).
- Releases: `pnpm grow-api:resolve` replaces the grow API client prerelease with the stable release that contains the same API commit, and `main` refuses any remaining prerelease before the production build.
- Shared links preview the Grow logo as a crop-safe 1200×630 card, with absolute URLs from `NEXT_PUBLIC_GROW_SITE_ORIGIN` (#840).
- On phones, drag a tree or map detail panel between title-only, peek, and full height without clearing the selection. Reopening starts at peek (#798).
- Sentry: events carry their environment (`staging` on `develop`, `production` on `main`) and the build commit as release, both required while Sentry is active (#737).
- Home screen: Grow is added with its full-colour mark on black (Apple touch icon and web manifest, `home-*.png` from `/brand` `12.17.0`, #788).
- Genre tree: World stays anchored at the bottom of the genre wheel (6 h) and clicking its chip no longer rotates the ring; depends on `@behindthemusictree/genre-tree-view` `13.2.0` (genre-tree-view#527)
- Curation: umbrella genres are offered in the song assignment pickers, tagged as umbrellas. Assigning a song to one goes through with a non-blocking warning that the song is still to refine (#718).
- Mobile player: a mini bar while paused, a compact player above the navigation, and a full-screen expanded player (`?player=true`), all on one video surface so playback continues across them. Every presentation, desktop included, has a close button that stops playback. Depends on `@behindthemusictree/app-kit` / `app-kit-ui` `44.3.0`.
- Depend on `@behindthemusictree/grow-api` `0.1.0-next.18`: the region map lexicon (`GET regions/map/genres/`) no longer returns `wikidataId` (BehindTheMusicTree/grow-the-music-tree-api#727). Nothing in production code read it; the map lexicon fixtures drop it (#667).
- `AGENTS.md`: `src/components/ui/` is a local folder, unrelated to the `@behindthemusictree/ui` package.
- Depend on `@behindthemusictree/grow-api` `0.1.0-next.13` and `@behindthemusictree/app-kit` / `app-kit-ui` `44.0.2`: reference reads follow the generated contract, so the `canonical` scope is `global`, country regions carry `startYear` / `endYear`, and a current region map rejects a region kind the contract does not list (archives still accept one) (#647, #648).
- Curation review: show the `redirect_self_edge` reason (a merge that points a rule onto its own item) with its own label, now decided by the API instead of inferred from the target (#634).
- Recover artists from an eligible historical Gold run in the admin history.
- Depend on `@behindthemusictree/grow-api` `0.1.0-next.5`: the genre history read and the server reads of genre name conflicts and unaccepted roots validate responses with the published contract schemas (#598). It is a prerelease: before the next release, Grow API must serve these contracts in production, and the package must be stable or the `next` pin explicitly approved. The region map now reads the contract's `global` index and archived indexes, which repairs `/map` against the current API; genealogy and genre update (PUT) responses are validated against the contract too.
- The region map outlines every region that lists the selected genre and frames them all together, taking the short way round the antimeridian (#609). A genre search result now opens the genre without choosing a region, and its detail lists the first two regions followed by `+N`.
- **Pipeline runs**: while Grow merges an import, the run shows its step, attempt, last sign of life, SQL wait and bootstrap note (with a warning when its telemetry is stale); a running step shows « habituellement ~N min » and « plus long que d'habitude » past the poller threshold (not during a graph bootstrap); the progress bar weights each stage by its median duration. Reads `activeImport` and `typicalStageSeconds` from `pipeline/runs/latest/`: deploy after the grow endpoint that serves them. Tests in `labels.test.ts` and `PipelineRunPanel.test.tsx`.

- **Pipeline runs**: the graph import is its own step (`importing_graph`, « Import du graphe des genres ») after « Import des arbres de genres », a step that never ran before a recorded one is hidden instead of staying « à venir », and the run line reads « démarré le 24/11 à 02:00 · durée totale / durée écoulée : … ». Needs the grow `importing_graph` stage; deploy with or after it. Tests in `labels.test.ts` and `PipelineRunPanel.test.tsx`.

- The admin panel shows completed and elapsed step durations for both branches of a full pipeline run, and reports active WDQS retries.

- Touch-phone landscape navigation and detail panels share the left half of the screen, including beyond the desktop width breakpoint.

- Mobile navigation now provides Tree, Map and About tabs above the device safe area.

- **Pipeline runs**: the run's step list shows the Discogs ingestion, the Gold build and the region map upload and merge (`ingesting_discogs`, `building_gold`, `uploading_region_map`, `merging_region_map`), and the `building_genres` step is labelled « Ingestion Wikidata et construction des genres » since it waits for the parallel wikidata chain. A stage a kind doesn't list lands on the nearest earlier step. Needs the grow stages of migration `0128`. Tests in `labels.test.ts` and `PipelineRunPanel.test.tsx`.

- Curation review: the `overview_name_ambiguous` reason (several overviews share a name without a distinct qualifier) has its own label and names the member count when the API returns the members (grow-the-music-tree-api#873).

### Changed

- Curation: the add/edit form shows a list to choose from, with nothing preselected, for columns with a closed set of values (genre merge operation, genre scene), and rejects any other value. Depend on `@behindthemusictree/grow-api` `19.0.0-next.10`, which provides `choices` (BehindTheMusicTree/grow-the-music-tree-api#950, #977).
- Curation: CI fails when the API client adds a column kind the add/edit form does not support (#979).
- The genre tree breadcrumb root shows the tree mark and the region map one shows rotating globes, instead of a house; depends on `@behindthemusictree/genre-tree-view` `15.0.0` (#906).
- Tooling: `@behindthemusictree/genre-tree-view` is developed in this repository (`packages/genre-tree-view`, with its playground and browser tests), imported from BehindTheMusicTree/genre-tree-view with its history. The app consumes it as a workspace package instead of an npm release (#948).
- Phones: dragging a tree or map detail panel moves it without resizing it on every frame (`@behindthemusictree/ui` `0.42.1`, #870).
- Track rows: the genre and artist panels use the tracklist design (title with the artist below, genre column, album on a wide list; on a narrow curation list the genre follows the artist), and a non-playable song no longer has a grey background (#915, #916).
- Region map: reads only grow-api's dated region graph (version 2) and derives the current year in the browser, so the map, search and `region` links follow the regions active that year. Needs grow-api to serve version 2. Regions gain the `district` kind and drop the `point` parent relation: a city with a boundary is drawn and listed as an area, one without as a point (#679).
- Region map: the ocean, lakes and rivers are a darker blue, and outside night mode no face of the globe is darker.
- Track rows share one component across the genre and artist panels and the tracklist, with the same position play control, current-track title and non-playable state. The genre panel's separate hover play button and ring loader are gone. The play icon now appears only on the hovered row, not on every row while the pointer is anywhere in the page (#886).
- Track rows show a music note instead of the position number (#902).
- The music note of a non-playable track row is faded (#908).
- Backend failures are scoped (#734, #765): a read area shows its own error with Retry, a failed write or unopted query gets one toast, a network failure shows an offline banner that the next backend response clears, and auth keeps its popups. Only terminal failures reach Sentry.
- Test suite: genre tree integration tests wait for the grouped selection counts to commit before sampling, and Vitest wait budgets are widened, so local runs under CPU load stop failing on timing.
- Genre tree: `@behindthemusictree/genre-tree-view` `14.0.1` reduces the work needed to fit the wheel and place labels on first render.
- Grow actions show pending feedback on their own control instead of the page-wide overlay, and a second activation is ignored while a write is in flight. Only tree-restructuring writes (create, rename, reparent, alias, set root, exclude, delete) and the full-list or full-text writes (essential songs, genre summary) keep the blocking overlay. Move and Unlink popups cannot be closed while their write is pending. Depends on `@behindthemusictree/ui` `0.34.0` (`Button` `pending`).
- Genre tree: the World subtree fold is the collapsible root of `@behindthemusictree/genre-tree-view` `14.0.0`. Collapsing it clears a selected or zoomed descendant in place, without a history entry.
- Genre tree on touch screens: the zoom card keeps only Fit (pinch zooms), and a double-tap zooms around the tapped point; depends on `@behindthemusictree/genre-tree-view` `13.4.0` (genre-tree-view#567, #569) and `@behindthemusictree/ui` `0.32.0`.
- Workspace packages renamed: `@behindthemusictree/app-kit` is now `@behindthemusictree/grow-core` (headless) and `@behindthemusictree/app-kit-ui` is now `@behindthemusictree/grow-ui` (styled). Both stay private; no runtime behaviour change. Perf artifacts record `growCore` / `growUi` keys (#779).
- Genre tree: depends on `@behindthemusictree/genre-tree-view` `13.0.0` (app-kit-ui in the workspace), which keeps only the Pop/Core view; the outline, wheel and stacked views are removed from the package (BehindTheMusicTree/genre-tree-view#531).
- Genre tree: the World subtree toggle uses the same floating card as the size metric toggle, instead of a bare icon.
- Genre tree: the World subtree is collapsed by default and opens from a « World subtree » toggle on the tree; a shared link to a World genre still opens it (#742).
- Sentry: the DSN comes from the `NEXT_PUBLIC_SENTRY_DSN` build arg (repository variable `SENTRY_DSN`) instead of being hard-coded, and now points at the Grow front project; the build fails when Sentry is active without a DSN (#736).
- Region map: the About button opens the About panel over the map instead of navigating to the tree. Choosing a region, genre, artist or song closes it.
- CI: the `grow-api contract (prod)` check runs from its own `grow-api-contract.yml`, triggered only by pull requests to `main`, so a push run can no longer report a skipped check with the same name (github-config#195).
- Region map, below `md`: the selected region's or genre's name and its Close control move from the search field to the panel header, so the search field stays empty. Depends on `@behindthemusictree/app-kit` / `app-kit-ui` `45.0.0` and `@behindthemusictree/ui` `0.28.0` (app-kit#633).
- Depend on `@behindthemusictree/ui` 0.28.3 (from 0.28.0): the mobile detail sheet's grabber takes the header accent, and a vertical drag on the sheet header resizes the sheet, restoring a 44px resize target (BehindTheMusicTree/ui#93, #95).
- The region map displays present-day countries and hides former states from the map and place search (#664).
- The region map resolves its genres by the lexicon's `itemId` instead of `wikidataId` (#662): map search, direct and inherited region overviews and the regional/global genre choices of a region all read the map lexicon and open genres by uuid, so `LOCAL:` graph identities without a Wikidata ID are searchable and open. A selected region requests the lexicon itself, including on a cold deep link. Depends on `@behindthemusictree/grow-api` `0.1.0-next.17` and needs Grow API with BehindTheMusicTree/grow-the-music-tree-api#719. Genealogy keeps its Wikidata lookup.
- Update app-kit and app-kit-ui to 44.1.0, whose `useRegionGenreLexicon` types its entries from the installed grow-api, so the region lexicon no longer casts its result to get `itemId` (#662).
- **Admin curation** follows the Grow API contract that renames the canonical tree to `global` and types genre edges (#598, #606): curation lists, edge rules (relation, target and action), review, history and import runs read the new shapes only, so these pages need a Grow API that serves it.
- The region map's darkest density colour is now a medium blue instead of navy.
- Update app-kit and app-kit-ui to 43.1.4 so genre-tree dragging starts immediately from labels and chips.
- Update app-kit and app-kit-ui to 43.1.3 for smoother touch pan and zoom in the genre tree.

- Use the Music Map mark from brand 12.15.0 in the Map control, with full color on the Map view and diagonal shading when night mode is enabled.

- Added a black background behind the desktop navigation buttons.

- Updated the navigation mark and favicon to the latest Grow brand artwork.

- Use the circled Grow brand mark for the Tree navigation button.
- Jobs that run on a runner declare a literal `timeout-minutes`, so a hung job is cancelled within a bound; no job or trigger changes.
- Depend on `@behindthemusictree/app-kit` and `@behindthemusictree/app-kit-ui` `48.1.0` (from 47.0.1), `@behindthemusictree/grow-api` `0.1.0-next.43` (from next.30) and `@behindthemusictree/ui` `0.29.0` (from 0.28.4), which the app-kit-ui peer requires.
- The tree's `zoom` link parameter takes genre UUIDs only; links carrying a playlist UUID no longer focus a genre.
- End-to-end runs start the standalone server through `scripts/serve-standalone.mjs`, which copies its static assets and fails without a build; a server already on port 3100 now fails the run instead of being reused.

### Removed

- Install: the `legacy-peer-deps` setting in `.npmrc`, which pnpm does not read.
- **Breaking** (internal packages, no release): `ConnectivityErrorPopupRenderers` loses two renderers, the `NetworkErrorPopup` components are gone, the `queryClient` singleton gives way to `createQueryClient({ onFallbackError })`, `skipGlobalError` and `TracksFailureAlreadyReportedError` are removed.
- Unused `FormPopup` and `SyncButton` (no callers).
- Pipeline run telemetry no longer accepts the retired `legacy_silver` variant or the `building_wikidata_silver` stage (#783). The Grow API drops both (its migration clears stored telemetry that carried them); the panel and history schemas follow.
- **Genre tree**: the outline view is gone; the tree always renders pop-core. `ViewModeToggle`, `GenreTreeViewModeProvider` and the view mode URL handling (dropping `view` and `zoom` on a mode change) are deleted (#702).
- The region detail panel on the map no longer shows the « Focus » button (the tree view keeps it). `RegionDetailPanel` stops passing `onZoomIn` to `GenreDetailPanel`.
- Removed the `PR Description Workflow` section of `CONTRIBUTING.md` and the matching `AGENTS.md` rule: the shared `create-pr` skill is the only source for pull request descriptions.
- Drop the tracked `.agent-plans/.gitignore`: plans now live in the common git directory.

- Remove the local issue forms and `config.yml`: new issues use the shared forms from the organization `.github` repository.
- References to HearTheMusicTree, which is no longer maintained, are removed from the docs, the About page and the app-kit site URL examples.
- The `apps/playground` Vite app is deleted; its three browser journeys (genre ancestry, image cover, mobile search) now run in the root `e2e/` suite against the built app (#755).

### Fixed

- Region map: restore the stars, Moon, Sun and night shade after the browser restores a lost WebGL context.
- Genre tree: with no genre selected, an artist, song or host panel that opens before the tree is ready no longer offers its Hide or Extend tabs, so it can't be hidden before it appears (#939).
- Map: zooming and dragging stall less, as the starfield no longer queries the GPU on every frame.
- Phone landscape: the player no longer covers the detail panel header. It takes the right half of the screen while playing and the right half of the footer when paused, and the map no longer pushes the sheet under the tabs (#932).
- Genre tree: a genre opened by URL is centered in the area the detail panel leaves visible (#903).
- Region map: a link with an unknown `region`, a `genre` and no camera frames the genre's regions instead of staying on the world view (#920).
- Genre tree: the Family section of a genre without parents (e.g. world music) collapses and expands again, chevron included; the “N children” title no longer overlaps its header. Depends on `@behindthemusictree/genre-tree-view` `14.4.1` (BehindTheMusicTree/genre-tree-view#622, #623).
- On phones, the docked player's rounded corners show the content behind them instead of the white page background (#899).
- Genre tree on phones: dragging the sheet no longer pays for the wheel backdrop on every frame; depends on `@behindthemusictree/genre-tree-view` `14.3.1` (BehindTheMusicTree/genre-tree-view#617, refs #870).
- Region map: selecting World music no longer says it has no region on the map; the breadcrumb shows its World root crumb alone (#907).
- Genre tree: the floating busy ring is gone; loading feedback now shows on the control that causes it (size toggle, Make pop/core, artist chip), and the tree stays on screen while it loads or refetches (#833).
- Genre tree: the first selection with the detail panel closed centers the node in the area the opening panel leaves visible, above the mobile sheet or beside the desktop panel (#882).
- Sentry: unexpected backend failures outside React Query are reported once: player song load, playback context (once per outage), list restore after a country change, and the raw `fetch` mutations (artist recovery, genre undo). Every backend 5xx, including 501 and 520–524, is now a `BackendError` (#877).
- Region map: a map without `sources` is read as a legacy archive, so the region map loads while staging still serves maps without the geography credits. Depend on `@behindthemusictree/grow-api` `19.0.0-next.4`, which requires `sources` on current maps (#862).
- CI: the scheduled Grow API health check requires a healthy origin and accepts Cloudflare's challenge of GitHub runners on the public route, instead of failing on every run (#754).
- Tracklist: clicking a track selects that track instead of the one below it, so no spinner stays stuck and autoplay, Next and Previous continue from the right track. A click made while another list is loading is no longer overridden when that list arrives (#880).
- Player: Next and Previous pressed while another list is loading are no longer overridden when that list arrives (#888).
- Player: closing the player cancels playback still pending (a loading list, the next page, a delayed skip), so it no longer restarts by itself. Play on the same artist or genre works again after a close (#892).
- Failed reads recover once the backend answers again, with the area's Retry on its own error (#868).
- Region map: a late song-list error for the previously selected region no longer blocks the newly selected region (#672).
- Phones: a touch tap on a playable row of the genre detail panel or on a track in the track list plays that track, and the list shows it as current; the play column is hidden there, and unplayable rows stay inert (#752).
- Region map: the camera returns with the Region map link after a Tree visit, for the same genre, artist or song, and a copied Map link opens at its `at` camera (#822).
- Phones: dragging the genre tree's detail sheet up covers the search field instead of hiding it, and the search keeps its query and focus (#836).
- `/admin` renders again for signed-out visitors (HTTP 500 since `@behindthemusictree/ui` 0.34.0): depend on `@behindthemusictree/ui` `0.34.2`, which attaches a click handler only while a button is pending (#843).
- Sentry: API contract mismatches (a 400 from a query, a 400 from a mutation without field errors, a response that fails its schema) are reported with their paths and codes, not their values; form validation errors are not reported (#815).
- Genre tree: going from the region map back to the tree keeps the World subtree choice, the zoomed genre and the viewport.
- Phones: every compact portrait detail sheet (genre, artist, song, region, tradition), on the tree and the map, shares one header: the title and action circles sit at the top under the handle, the actions and Close are grouped as circles, and the handle ends where the panel's rounded corner ends. The landscape phone sheet keeps the library padding. All five sheets offer “Extend panel” in that header on phones, and in landscape an extended sheet uses the full width instead of half. Depends on `@behindthemusictree/ui` 0.41.0 (BehindTheMusicTree/ui#150, BehindTheMusicTree/ui#155, #878).
- CI: the image build logs in to Docker Hub before pulling the Buildx builder and the node base image, so staging and prod deploys no longer fail on Docker Hub's anonymous pull rate limit (#817).
- Sentry: unexpected backend failures (5xx, and `BAC5000` without a response) from queries and mutations are now reported, with their route model and status only; handled errors are not reported.
- Reads retry a transient failure before showing an error; a 404, an expired session, an invalid input or a response that breaks its schema is not retried. Playback and search requests keep their own retry policy (#814).
- Region map: selected zones no longer get a dark blurred halo around their outline.
- Selected countries and subdivisions stand out in emerald on the region map, even when they have no songs.
- Region map: on mobile, an expanded detail sheet now covers the search bar instead of passing under it.
- Mobile navigation: the About tab now appears with Tree and Map on first load instead of popping in after them.

- Zooming into the genre tree no longer leaves it blurry: update app-kit and app-kit-ui to 44.1.1, which pulls genre-tree-view 10.2.1.

- The region map frames nested zones by their member regions and recognizes countries reached through a subzone.

- Browser journeys (Playwright) serve the current Grow API payloads again: since app-kit 44 the app rejected the frozen stubs, which failed 23 of 28 journeys.

- Browser journeys no longer fail at random on the first-load skeletons and the landscape sheet drag: they wait for the hydrated placeholder and the end of the sheet animation before measuring.

- "Set as root" sends `PUT genres/{uuid}/` with `parent: null`, since grow-api 17.0.0 removed `POST genres/{uuid}/set-root/` (`growApi.minVersion` 17.0.0) (#598).

- Keep genre modification history visible when Grow API adds a new action.

- Undo song genre edits through Grow API's undo token so a batch can restore each song's original attribution and curation rule.

- Show Geohistory ingestion failures in the pipeline run status and history.

- **Agent directories**: Keep plans and scratch data out of Git while tracking the directory ignore rules.

- Genre review suggests the parent's name instead of the technical Wikidata suffix for flagged genres. Validate saves the displayed suggestion or the administrator's edits; genres without a parent keep their existing names.
- The region detail panel no longer says the genre “Music of <region>” failed to load when a region overview cannot be loaded; it always shows « The music genre covering <region> could not be loaded. », since overviews are now generated `LOCAL:region-*` items. Covered by `RegionDetailPanel` tests.
- The admin session is bound to the grow-api upstream it was issued for: after `GROW_API_ORIGIN` changes (or for a cookie with no recorded upstream) the session reports `UpstreamChanged`, the admin is asked to sign in again, and the proxy no longer forwards a Google ID token minted for another OAuth client (which grow-api rejected with 401, including on public reads). Covered by `isBoundToUpstream`, `jwt` callback and `getAdminIdToken` tests.

### Added

- The admin pipeline run panel lists every stage of the run (full 11, curation 8, sync 5) with `StepList` from `@behindthemusictree/ui` 0.23.0: passed stages are ticked, the current one is marked (with the upload `x/y` count) and a failed, cancelled or expired run shows the stage it stopped at. Covered by `stepsOf` and panel tests.

### Changed

- Consume the published UI 0.26.0 responsive panel-framing contract through updated app-kit packages, replacing the temporary local UI patch.

- Using published app-kit/app-kit-ui 43.1.0 and UI 0.25.0, mobile tree and map search contain the account control in place of the search icon and fill the width only below 640px. Page navigation aligns with the floating controls and both respect the bottom safe area. Search leaves the resize handle clear while the map detail sheet is fully expanded, with browser coverage for expanding and collapsing the map sheet.
- Make the tree, region map, and About navigation icons fill their buttons without inner spacing.
- Size the About navigation button at 80% of the tree and map buttons.
- Toggle night shading by pressing the Map button while already on the map; remove the separate moon control and shade the globe icon's right half along a 23.44° tilted axis when enabled.
- `@behindthemusictree/ui` 0.22.0 → 0.24.0.
- **Region map**: the night mode toggle moves from the navigation into the map's floating controls at the bottom right, next to the new zoom buttons, in the same style as the genre tree's controls (`FloatingToggle` from `@behindthemusictree/ui` 0.24.0).
- **Region map**: the globe is no longer dimmed on the lit side; the night side (half facing away from the Sun) is dimmed only when night mode is on, and darker than before (50 %). Replaces the permanent dimming of the Sun entry below.
- Pages use the shared `Page` from `@behindthemusictree/ui` 0.22.0 (map, genre tree and genealogy as `canvas`; admin as document pages) with the brand base styles (`@behindthemusictree/brand` 12.13.0); the local `Page` and the dead `app col center` classes are removed, and `AppContent` no longer wraps routes in its own `<main>`.
- Curation, genre-curation, import-run, review and genre popup forms use `Input`, `Select`, `Textarea` and `Checkbox` from `@behindthemusictree/ui` instead of raw form elements with local border and padding classes; the global `input` background rule is removed and ESLint rejects raw `input`, `select` and `textarea` in JSX.
- The "Modifications" (genre history) section of the genre side panel is only shown to admins, on the tree and on the region map.

### Added

- **Region map**: zoom in, zoom out and fit-to-world buttons at the bottom right, like the genre tree's (hidden on touch screens, where pinch replaces them); zoom in and out are disabled at the zoom limits, and fit keeps the selected region. Covered by `RegionMapControls` and canvas tests.
- **Region map**: a moon button at the bottom right toggles night mode (dims the globe's hidden side); off by default and not persisted, shown only on `/map`, with tests for the provider, the button and the layer.
- **Region map**: without a URL camera or a target region, the globe opens at the same world zoom but turned to the visitor's country (from the playback context, which waits for it before opening; a failed or unknown country keeps the current world view). The country is found through an optional `isoCode` on the index's country regions, which the schema now accepts; until the pipelines publish it the map opens as before. Requires this release deployed before the pipelines publish an index with `isoCode`.
- **Region map**: a Sun shines 130° from the Moon as seen from Earth (the side its gibbous phase implies): a bright disc with a soft halo, as large as the Moon, fixed in the sky like the stars and hidden by the globe (one more MapLibre custom WebGL layer, no repaint when idle). One `SUN_DIRECTION` drives the disc, the Moon's shading and the style `light`, so the atmosphere glows on the Sun's side (`atmosphere-blend` lowered to 0.25), and the globe is dimmed (lit side −30 %, night side darker, with a soft terminator; one full-screen ray-cast pass).
- **Region map**: a Moon hangs beside the globe at its true distance (60 Earth radii, radius ×3): gibbous, with procedural maria, parallaxing against the stars, scaling with zoom and hidden by the globe (one more MapLibre custom WebGL layer, 4 vertices, no extra repaint when idle). The shader helpers are shared with the starfield (`glProgram.ts`).
- **Region map**: the globe floats in a dark space with ~3,000 static stars that turn with the camera as if the sky were locked to the globe (one MapLibre custom WebGL layer, no repaint when idle); the sky and horizon colours are darker to match.
- Admin curation edits genre edges (canonical and regional parents, accepted roots, regional overviews, secondary parents) from the genre page and a new `/admin/curation/edges` page, with relation filter, search and history.
- **Artist panel shows the artist's origin** (begin area, else area) as a link to its region on the map (`renderPlaceLink`), on the tree and on the map, with a test. Bumps `@behindthemusictree/app-kit` and `app-kit-ui` to 42.0.0 (`ArtistDetailedSchema` requires a nullable `origin`; the e2e artist fixture carries one). Requires grow-the-music-tree-api #462 deployed.
- **Genre panel shows the genre's Wikimedia Commons image** above the summary, with its author and license credit; nothing is shown for genres without one. Comes with `@behindthemusictree/app-kit` and `app-kit-ui` 41.0.0 (no Grow code change). Requires the grow API's genre `image` field (grow #461), deployed before the pipelines send it.
- The curation review lists the new reasons `invalid_rule` (with the pipeline's `evidence.detail`) and `exclusive_parent_regional` (pointing to « Genres maintenus canoniques »), with tests. Needs grow-the-music-tree-api 16.0.0.

### Changed

- **Region map**: the night side of the globe is less dark (night dim 0.55 → 0.45).

### Documentation

- Removed the contributor guidelines and example entry from `CHANGELOG.md`: the example duplicated the `[Unreleased]` heading and led agents to write entries in the wrong place, and the conventions now live in the shared `create-pr` skill.

### CI

- Pushes and pull requests run the `org-conformance` check (github-workflows v6.5.0), which `required-checks.json` in github-config declares as an optional job.
- Give every workflow the canonical `concurrency` group: pull-request runs of the same branch cancel the older run, and `release-tag` runs once per pushed commit without cancellation (agent-drift, api-public-health, branch-protection, labeler, pr-size-labeler, pr-type-labeler, release-tag, validate).
- Check that mobile tree controls remain visible above the bottom navigation.
- Playwright browser journeys on a production build with frozen API fixtures keep the genre, artist and song URL params and tab titles right across the tree and the map (`pnpm test:e2e`, `e2e` job).
- Removed the per-repo graphify `hook-guard` in `.claude/settings.json` and its graphify blocks in the tracked git hooks (the whole `post-commit` hook and the graphify part of `post-checkout`); the global agent-config freshness hook replaces it.
- Pin the shared release workflows to the lag-tolerant github-workflows commit 79c1362, so tag creation tolerates GitHub read-after-write delays.

### Changed

- **Region map**: the Sun now sits at its real position (the sub-solar point at the current time) and follows the day, refreshed every 10 s; the Moon is always opposite it, so it is full and only shows from the night side. The terminator, the Sun, the Moon's shading and the atmosphere light all read the same direction.
- `@behindthemusictree/app-kit` and `app-kit-ui` bumped from 42.0.0 to 42.0.1: `ArtistOriginSchema.kind` is nullable, so an artist whose origin has no kind no longer fails to parse. No Grow code change was needed.
- An empty `?genre=`, `?artist=`, `?song=`, `?region=` or `?tradition=` is read as no selection (`src/lib/entityParams.ts`) by the tree, the map, the genealogy view and the view-switch links, so `?artist=` no longer requests `artists//genre-counts/`. The map no longer keeps its own "Genre unavailable" overlay for a malformed `?genre=`: like the tree, it hands the value to the panel, which says the genre was not found.
- The region "Zoom to" and tradition "Open in genre tree" buttons, and the genre curation danger zone (alias, root, exclude, delete), become round action buttons with a label underneath, in the same action band as the other detail panels.
- The region map index schema reads the lean index the pipelines are moving to, and still reads the current one: `boundaryStatus`, `mainBbox`, `drillable` and the genres' `rule` are optional. A region with no boundary is one with `bbox` and `centroid` null, `mainBbox` falls back to `bbox` and `drillable` to `childIds.length > 0`, so the map code reads one shape either way.
- `@behindthemusictree/ui` bumped from 0.21.1 to 0.21.2.
- `@behindthemusictree/app-kit` and `app-kit-ui` bumped from 40.1.0 to 41.0.0: a 404 on a genre, artist or song opens a closable "not found" panel instead of the BAC4040 connectivity popup, and a GET 404 from any other query now reports `isError` rather than the popup. The `?genre=` value is handed to the panel as is, so `useGenreTreeUrlState` no longer exposes `invalidGenre` and the page's "Genre unavailable" overlay is gone; `RegionMapSearch` reads the new `useFetchGenreDetail` result.
- `@behindthemusictree/app-kit` and `app-kit-ui` bumped from 39.0.0 to 40.1.0 (pulls `genre-tree-view` 9.2.1): the genre detail panel colors a genre and its family from the tree again, an open artist keeps the whole tree with genres outside their footprint muted, and a failed genre playlist load shows the error popup. No Grow code change was needed.
- Genre, artist and song panels get Play buttons with playable counts and the tree's node colors, and the detail panels now rely on the panel body for their margin: `@behindthemusictree/app-kit` and `app-kit-ui` 39.0.0, `ui` 0.21.1, `brand` 12.12.0. The region, tradition and About panels drop their own padding so the margin is no longer applied twice, and the curation selection bar spans the panel edges.

- Removed the graphify `merge=graphify` git attribute, which pointed at a machine-specific merge driver; the global agent-config freshness hook keeps the graph fresh.
- Text sizes follow the brand type roles (`text-title`, `text-heading`, `text-body`, `text-caption`) across curation, about, admin, menu and popups; the global `h1`/`h2`/`h3` sizes, `text-1.5xl` and `.page-title` are gone, and ESLint rejects Tailwind size classes and arbitrary sizes (`text-[length:…]` stays for commented exceptions).

- On the region map, the search box follows the shared layout tokens and the breadcrumb sits right under it, centred on the map.

- The type scale follows Google Maps' density: `@behindthemusictree/brand` 12.11.0, `ui` 0.20.0, `app-kit` and `app-kit-ui` 38.0.0 (the search box is centred in the panel).

- The genre tree's tab title keeps the app name while the genre panel is open, like the map, instead of naming the artist or song filter beside it.

- The region map no longer shows the « Regions without a boundary » bar above it. Those regions stay reachable through the search and `?region=`, and the panel says when a region has no boundary.

- The left bar is gone: the detail panel sits against the left edge, and the Tree, Map and About buttons sit at the bottom left, moving to the right of the panel while it is open. Genealogy is reached from the About page.

- Switching between the tree and the region map keeps the open genre; the map frames its region on opening, or says the genre has no region.

- The region map opens artist and song panels (`/map?artist=` and `/map?song=`) from search, genre tracks and family links, and the Tree and Map buttons carry the open artist or song across views. A genre outranks a song, a song an artist, and an artist a region.

- The five lists replaced by genre edges no longer appear among the curation lists; the curation review links an edge rule to its genre page.

- Tree and map genre links now use genre entity UUIDs. Playlist UUID links are no longer interpreted as genre selections.

- On the map, the search box alone shows the selected region or genre and closes its panel: the panel header has no title or close cross, and the search cross appears only while a panel is open and unselects the item. Closing a genre opened from a region now closes everything; browser back returns to the region.
- Removed the local pull request template; the organization-wide template from `BehindTheMusicTree/.github` applies.

### Fixed

- The genre tree no longer loads blank on first visit when the playback country resolves while the tree request is in flight. Upgrade `@behindthemusictree/app-kit` and `app-kit-ui` to 36.0.0 and read country-dependent data (song detail, to-refine songs, player track loading) through the explicit playback binding.
- Open regional search results in the current view, including descendants absent from the map index. Genre details work without a visible tree node or region, preserve map context during family navigation, and reopen on repeated selection.
- Remove the region selection halo, which produced dark artifacts along intricate coastlines, and round zone halo joins.
- The region map now centers on any selected region (map click, URL, back/forward) and on a selected genre's region, and fits the whole region in the part of the map the detail panel leaves visible.
- The region map keeps at least a third of the map visible when fitting beside a wide detail panel, and recenters again on a region reselected after the selection was cleared.
- Switching between the tree and the map no longer copies the map camera (`at`) into the tree URL; an artist or song tab title survives Next's metadata update, and the map titles the tab after the panel it shows rather than a hidden artist. The URL parameters of both views are documented in `docs/pages/map.md`.

### Improved

- Direct coding agents to the established performance measurement and search profiling procedures.
- Keep search typing within the search panel and reuse indexed place and genre names for faster local results.
- Reuse the region lookup between map and genre search for each cached region index, and prepare descendant lookups once for map focus.

### Added

- Add repeatable browser search profiling with recorded run metadata, trace checksums, and a documented evidence-retention procedure.
- Add a repeatable tree and region-map network snapshot script and record the staging baseline.

### Fixed

- Keep regions without a boundary searchable and selectable, show their genres, and avoid camera or hover geometry for them.
- Use explicit genre playlist counts for tree sizing and preserve separate catalogue and playlist summaries in the shared genre panels.

- Link songs: the search text is kept when switching tabs, and results no longer empty on each keystroke while a track is playing (app-kit 33.3.0).
- Genre picker: searches the canonical tree with the ranked genre search (typo-tolerant) instead of a paged list.
- Give detail panel scrollbars consistent theme colors and sizing.
- Region map: zoomed-out coasts no longer look hairy. Borders use round joins instead of spiky miters and are half as thick at world scale.
- Limit shared-package style scanning to package output so local linked-package production builds finish without scanning nested dependencies.

### CI

- Automate stable release tags from the version and changelog on `main`.

### Added

- Genre tree search also lists places and regional genres (from the region map index and genre lexicon, loaded on first focus); picking one opens it on the map.
- **Region map**: a search box over the canvas (top-left, full width on mobile) finds places, overviews and regional or canonical genres linked to a region, other genres, artists and songs. Places and region genres are matched in memory, ranked and accent-insensitive; the genre lexicon (`regions/map/genres/`) loads on the first focus. Picking a place or genre selects its region, frames it and opens the genre in the panel; other genres open in the tree, artists and songs in their tree panels. The breadcrumb moves below the box. Needs app-kit and app-kit-ui 33.2.0, ui 0.18.0 and grow-api #414. Tests cover the region-genre index, the hrefs and the box.
- Region map index accepts an optional `hiddenRegions` list (subdivisions kept off the map), and the curation entry editor offers an entity picker listing drawn and hidden regions for `entity_id` columns, so a tradition can be attached to a subdivision that has no genre yet. Needs grow-api's `GET regions/map/attachable/`: deploy this app first, then grow-api, then the pipelines. Tested.
- **Region map**: the index schema accepts regions of kind `city` (point regions under an admin unit) and the optional `cityIds` on admin units, so the pipelines can publish city-level genre anchors. Must be deployed before such an index is imported.
- **Region map**: cities claimed by a genre are drawn as points (tileset layer `cities`, from their zoom band). They hover, show the region tooltip and open the detail panel on click, like any region.

### Changed

- **Link songs dialog**: song search goes through app-kit's `useSongSearch` (shared debounce and minimum length) instead of its own query.
- **Region map**: subdivisions appear and disappear with the zoom, as on Google Maps. Zooming in on a country reveals its regions, zooming out brings the country back, and a country's name stays a little after its regions show up. Each depth (countries, first-level regions…) is colored against its own peers worldwide. Zones show as a dashed outline with a clickable label within their zoom range, and the outline doubles in width while its label is hovered; zones spanning several countries only show a thick blue outline when hovered or selected, without tinting their interior. Country borders are dark. A region without songs of its own but inside a zone that has some gets the palest yellow instead of grey, and regions with songs start at light green. Clicking outside any region clears the selection. The breadcrumb follows the selected region's ancestry. The panel's "Focus on" becomes "Zoom to". The URL keeps the camera in `?at=lng,lat,zoom`, replacing `?path=`: old `?path=` links still open on their deepest level. **Needs the pipelines tileset with zoom bands** (`min_zoom`/`max_zoom`/`depth`, `zone_labels`): publish it before deploying.
- **Detail panels**: on desktop the panel now sits flush against the canvas edges, with no left, top or bottom margin, and panel sections have half the left padding. Needs ui 0.17.1.
- **Side rail**: the About button sits at the bottom of the rail at half size, the account button moves to the top-right corner of the screen, and the button of the current page is highlighted (white pill, dark icon).
- **Region map**: the "Zone" selector above the map is gone. Zones can no longer be selected from the map; a `?region=<zone>` URL still selects one and draws its overlay.
- **Region map**: selecting a country, region or zone puts it in focus. The rest of the map turns grey (each region keeps its lightness) and a soft halo surrounds the selection. A country or region keeps its subdivisions in color; a zone is filled from its own outline in its own color, so only its share of each country is lit (this replaces the orange tint of zones). Cities do not grey out the map. Zoomed past a country with songs, the parts its drawn subdivisions do not cover keep the palest tint instead of turning grey. Regions with songs now start at a clearer green, and subdivision borders are dark like country borders, thinner.
- **Breadcrumbs**: the region map and the genre tree share one breadcrumb. On the map it is now a floating card over the canvas like the tree's: a home icon for World, collapsed long paths, and the current region still reopens its panel. On the tree, clicking the current genre centers it and opens its info panel. Needs app-kit and app-kit-ui 32.0.2, ui 0.17.0 and genre-tree-view 8.2.0.
- **Labels**: hovering a tradition label on the genealogy chart or a region label on the map shows the pointer, and clicking it selects the tradition or region. Labels on the genealogy chart and the map get a contrast halo (black behind light text, white behind dark text) sized to the font. Needs app-kit and app-kit-ui 32.0.1, ui 0.16.0 and genre-tree-view 8.1.0.

### Added

- Use trusted edge country context for playback, prevent caching of contextual song responses, and show retry controls when playback context cannot be loaded. Requires app-kit and app-kit-ui 33.1.0; includes the 33.0 network-error prop migration.

- **Detail panels**: the genre, artist, song, region and genealogy panels share one shell. On desktop it sits flush against the left rail (the left margin is gone; top and bottom gutters stay), and the region and genealogy panels get the same bottom sheet on mobile and the same edge tab to hide and show the panel as the genre panel. Needs app-kit and app-kit-ui 31.0.0, ui 0.15.0, brand 12.10.0 and genre-tree-view 8.0.0.
- **Song search and detail**: the search box finds songs alongside genres and artists, and a song opens in a detail panel at `?song=<uuid>` (`/songs/<uuid>` redirects there). The link-songs dialog uses the new `library/songs/search/` endpoint. The curation genre picker uses the shared `Combobox`. **Must deploy together with the API song search endpoint.** Needs `@behindthemusictree/app-kit` and `app-kit-ui` 30.0.0 and `@behindthemusictree/ui` 0.14.0.
- **Region map**: clicking a region (country, continent, zone or sub-national region) selects it and opens its "Music of X" genre in a left detail panel, with a Focus action to drill in. Zones can now be drilled into too, and the selection, drill path and panel genre live in the URL (`?region=`, `?path=`, `?genre=`). Needs `@behindthemusictree/app-kit` and `app-kit-ui` 29.0.0.
- **Region map**: a region without its own "Music of X" genre opens the one of its nearest parent region instead (Normandie opens "Music of France"), from the index's new optional `inheritedOverviewItemId`. **Must reach production before a pipelines index carrying that key is imported:** the index schema rejects unknown keys.
- **Genealogy**: tradition names are always shown on the chart. Like the genre tree, the most-linked traditions (Wikidata sitelinks) get larger labels and appear at lower zoom; the rest appear as you zoom in, colliding labels are dropped, and the selected tradition is always labelled. Includes unit tests for the label layout. Needs `@behindthemusictree/ui` 0.12.0.

### Changed

- **Region map**: the index schema now requires `overviewItemId` and `inheritedOverviewItemId` (nullable) on every region. **Must not reach production before the published index carries both keys.**
- **Curation admin**: the lists `umbrella_genres` and `non_stylistic_genres` are now `umbrella_stylistic_genres` and `umbrella_non_stylistic_genres` (same labels). Needs grow-the-music-tree-api's migration 0102 and the-music-tree-pipelines' matching rename; merge together
- **Curation admin**: "Genres maintenus canoniques" follows the list's new name, `forced_canonical_genres` (was `canonical_overrides`). Needs grow-the-music-tree-api with the renamed list.

### Fixed

- **Genre tree, region map**: selecting a genre no longer opens its panel only to close it again when the zoom ends: URL updates now build on the current URL instead of a stale one. Panning and zooming also stop triggering a server request on every move.
- **Genre tree**: sector boundaries (the underground/EDM edge included) no longer stair-step while panning or zooming, and the wheel backdrop follows the tree without repainting. Needs app-kit and app-kit-ui 32.0.3 and genre-tree-view 8.3.0. The pinned genre-tree-view 8.0.0 tarball override, left from when the scope resolved through GitHub Packages, is removed: genre-tree-view now resolves through app-kit-ui, so the 8.1.0 and 8.2.0 changes the entries below require are actually installed.
- **Genre panel**: the Links, Summary, Essential and Songs sections get their padding, border and collapsible title back, as `PanelSection`s, by moving to `@behindthemusictree/app-kit` and `app-kit-ui` 32.0.0 (the summary and essential-songs editors now sit inside a titled section). Needs app-kit and app-kit-ui 32.0.0.
- **Genre panel**: the Modifications section is a `PanelSection` again, so it keeps its padding and border (genre-tree-view 8.0.0 removed the class it relied on). ESLint now rejects `gtv-info-panel-*` classes.
- **Region map**: the zone selector and region path no longer touch the edge of the side rail.
- **Region map**: opening a shared or reloaded `?region=<zone>` link now highlights that zone and shows it in the Zone selector, instead of only opening its panel.
- **Genealogy, region map**: the mouse cursor no longer stutters while hovering. The hover tooltip re-rendered the whole chart or map on every pointer move; only its text is state now, the position is applied directly.
- **Genealogy**: the schema accepts the `sitelinks` count the API now serves on every tradition (the strict schema would otherwise reject the new snapshot).
- **Header**: the Map and Genealogy buttons are round like About when their label is collapsed, instead of oval.
- **Region map**: pointing at space beside the globe no longer highlights, tooltips or clicks the region on the horizon in that direction.
- **Genre history**: a genre whose pop/core side was changed shows its Modifications panel again (it failed to load on the unknown `side_changed` action), with side changes labelled "Side changed core → pop".

### Changed

- **Curation admin**: the Parenté group follows the three parent axes: "Parent canonique imposé" (`canonical_parent`, was `main_parent`), "Parent régional imposé" (`regional_genre_parent`), and under Régional "Vues régionales imposées" (`regional_overviews`, was `regional_overrides`) and "Genres maintenus canoniques" (`canonical_overrides`). A parent rule in the review queue reads "Parent de" instead of "Parent principal de". Needs grow-the-music-tree-api with the three-parent-axes curation lists.
- **Navigation**: the floating header is replaced by a permanent icon-only rail on the left of the detail panel (tree, map, genealogy, About, sign-in/account, top to bottom). The app title next to the logo is gone, and the account menu opens to the right of the rail.
- **Genealogy**: the column header now starts at the top of the chart, since no floating header covers it any more.
- **Region map**: `/map` no longer shows the "Music by region" title or a "not computed yet" message; the page stays empty until a map is available.
- **Genealogy**: the chart fills the page width and spreads the years over the spare height. Its header extends under the floating app header, with centred region labels kept below the buttons. Crowded year labels and region labels too wide for their cell are hidden, and the empty column-label row collapses until you zoom in.
- **Cursor**: the genealogy chart and region map backgrounds show the arrow instead of the grab hand; regions and traditions show the pointer. The genre tree background does the same, with the pointer only on nodes and controls (`@behindthemusictree/app-kit` and `app-kit-ui` 29.0.1).
- **Header**: the Genealogy button is icon-only.
- **Genre tree**: the outline/wheel toggle sits in the floating controls next to the size metric. Both toggles use the floating segmented style, matching the zoom controls' height (`@behindthemusictree/ui` 0.13.0, `app-kit`/`app-kit-ui` 29.1.0).
- **Region map**: the map attribution control is removed.
- **Header**: the region map link's icon is now a globe that rotates through Africa, the Americas and Asia every few seconds (static under reduced motion).
- **Dev tooling**: `./scripts/dev-up.sh` now targets read-only staging by default; pass `--local` to start the local grow-api (`--restore`/`--no-restore` require `--local`).
- **Dev tooling**: `next dev` no longer rewrites `AGENTS.md` (`agentRules: false`); the Next.js guidance is now a hand-maintained section, so Next upgrades no longer leave a modified `AGENTS.md` that blocks `git pull`.

### Security

- Bump `vite` to 7.3.8, `cross-spawn` to 7.1.2 and the `postcss` copy pinned by Next 15 to 8.5.23 for published advisories.
- Clear the remaining dependency advisories: raise or add overrides for `ws`, `parse5`, `semver`, `terser`, `postcss-selector-parser`, `minimatch` (9 and 10 move to 11, which has the only patched releases) and `glob` (13 to 14).

## [3.22.1] - 2026-11-25

### CI

- Add organization conformance checks and safe workflow concurrency.

## [3.22.0] - 2026-11-03

### Added

- Curation page: the `region_overrides` list (region of a genealogy column's entity) appears in a new "Géohistoire" group, with a "Région" column title.

### Changed

- **Region map**: `/map` now renders on a MapLibre GL JS globe with smooth pan, zoom and animated drill-down, replacing the flat SVG chart. The accessible region list, tooltip and zone overlay are kept.
- **Region map**: `/map` now draws regions from a PMTiles vector tileset (Natural Earth, served from `NEXT_PUBLIC_TILES_BASE_URL`) instead of per-level GeoJSON. Drill-down switches a layer filter and fits the bounds with no network fetch. `NEXT_PUBLIC_TILES_BASE_URL` is a new required build variable (CI reads the `TILES_BASE_URL` variable); until a tileset is published the map shows "not computed yet".
- Install `@behindthemusictree/*` from the public npmjs registry (app-kit and app-kit-ui 28.0.2): no GitHub token is needed to install, build or run CI. Removed the `GH_PACKAGES_TOKEN_READ` build secret, the CI token guard and the Dependabot registry, and dropped the retired `assets` package from `transpilePackages`.
- Require grow-api 15.0.0, the version that serves the tileset region map index.
- **Region map**: the index schema follows grow-api 15's contract (`tileset` is the bare sha256 of `regions/<sha256>.pmtiles`, no `files` map); the unused GeoJSON file hook and schema are removed.

## [3.21.0] - 2026-11-01

### Added

- Show region and column headers on the genealogy chart as users pan and zoom.

- **Region map at `/map`**: a world map coloured by song count; click a country to drill into its regions, follow the breadcrumb back up, and overlay a cultural zone (e.g. Celtic nations) from the zone picker. Hovering or keyboard-focusing a region shows its song and genre counts, and regions are announced to screen readers. A zone that fails to load shows an error while the map stays usable. Requires the grow API's region map endpoints (`/v1/regions/map/`). The grow proxy now keeps an upstream immutable `Cache-Control`, so map files are cached for good.
- **Support on Tipeee**: the About page has a "Support TheMusicTree" section linking to the GrowTheMusicTree Tipeee page; clicks are counted in analytics (`tipeee_click`). Requires `brand` 12.8.0.
- **grow-api release gate**: `package.json` `growApi.minVersion` records the grow-api release this front needs. PRs to `main` and the prod deploy job fail unless prod grow-api's `/health/` reports at least that version, so a front release can't ship ahead of its API.
- **Pop/Core side toggle**: the genre info panel's Admin actions have "Make pop" / "Make core" on a root's direct children. "Make pop" is disabled, with a tooltip naming the current pop child, when the root already has one. Requires `app-kit` and `app-kit-ui` 27.1.0 and grow-api 14.7.0 (`growApi.minVersion`).

### Changed

- Use explicit deployment SSH and application origin variables in deployment workflows.

- Header labels animate when navigating, and genre and artist details provide shareable links.

- Updated app-kit and app-kit-ui to version 28.

- Removed two unused bindings so lint runs without warnings.

- Share project guidance and launch instructions across Claude and Codex with a drift check.

- **Header navigation**: the map link now appears before genealogy.

- **Pop-side curation columns**: the `canonical_genre_pop_side` list shows its new `root_item_id` / `pop_child_item_id` columns as "Racine" / "Enfant pop". Requires grow-api 14.7.0.

- **Genre tree on phones**: the header spans the screen width under 768px, and the search bar sits full width below it with the view-mode, Rotation and Add root controls in one scrolling row; buttons, search results and chips are at least 44px tall on touch screens; zoom buttons are hidden on touch screens (pinch and double-tap instead); the genre info panel opens as a bottom sheet; the page no longer scrolls sideways (`body` uses `100%` width and `100dvh` height). Requires `app-kit` and `app-kit-ui` 27.0.0 and `ui` 0.10.0.

### CI

- Check the production API version through its origin and monitor the public health endpoint separately.

- **PR labeler**: `.cursor/**` no longer maps to the `infrastructure` label.

## [3.20.0] - 2026-10-29

### Changed

- **Genre tree stays in place while it updates**: switching the node size, filtering by an artist or reparenting a genre no longer swaps the tree for the loading skeleton; a busy indicator shows in the tree's controls instead, and the skeleton only appears on the first load. Reparenting closes its popup as soon as the change is saved. Requires `app-kit` and `app-kit-ui` 26.0.0.
- **Undo after changing a genre's parent**: admins get a "Moved under …" toast with an Undo button that moves the genre back (not offered for a root genre). Requires `app-kit` and `app-kit-ui` 26.1.0.

### Added

- **Node size toggle on the genre tree**: a toggle at the bottom left of the zoom controls sizes nodes by song count or by the summed YouTube views of a genre's songs. The choice lives in the URL (`?size=views`; songs is the default and leaves the URL clean), so a copied link keeps it. Requires `app-kit` and `app-kit-ui` 25.0.0 and the grow API's `viewsCount` (grow-the-music-tree-api 14.5+).

### Removed

- **Dead edit-mode panel**: the title and parents editors, the secondary-parent editor and the rename hook were no longer rendered since `app-kit` 25.0.0 removed the edit-mode slots. The "Parent" action-band popup is the only parent-change flow. The genre tree's extra props are now type-checked so a slot removed upstream fails `pnpm typecheck`.

## [3.19.0] - 2026-10-29

### Added

- **Shareable genre tree URLs**: the selected genre (`?genre=`), the pop-core zoom frame (`?zoom=`) and the pan/zoom position (`?view=x,y,scale`) now live in the URL, so a copied link reopens the tree where it was. Selecting and zooming add history entries; panning only replaces the current one. Unknown genres and malformed views are dropped from the URL; switching view mode drops `view`. Requires `app-kit` 19.1.0.
- **Artists open as a panel over the genre tree** (`/?artist=<uuid>`) instead of a full page, compact first and expandable like the genre panel. Artist links from search, song rows and the player open it in place, and `/artists/<uuid>` redirects there. The panel expands, collapses behind the edge tab and closes on Escape; requires `app-kit` and `app-kit-ui` 20.0.0 (`genre-tree-view` 4.6.0).
- **Artist panel shows the artist's Wikimedia Commons photo** above the facts, with its author and license credit linking to the Commons page and the license. Nothing is shown for artists without a photo. Requires the grow API's artist `image` field (grow #334/#335).

- **Artist-filtered genre tree** (`/?artist=<uuid>`): picking an artist narrows the pop-core and outline views to the genres the artist has songs in (plus their ancestors and Mainstream Pop). The filter stays while genres are selected (`?artist=<uuid>&genre=<uuid>` scopes the genre panel to the artist), survives reload, and is cleared by the artist chip's x or by closing the artist panel. A first-load `genre` outside the artist's tree is dropped. Requires the grow API's `GET /v1/artists/<uuid>/genre-counts/` (grow #336).

### Changed

- **zod 4**: `zod` moves from 3.24.3 to 4.6.7, closing the open zod advisory, and `@behindthemusictree/app-kit` and `app-kit-ui` to 24.0.1 (zod 4 schemas across the hook boundary). `z.record` takes explicit key and value schemas, the `zod@4` override is dropped, and test UUID fixtures are RFC 9562 valid because `.uuid()` is now strict. `pnpm-workspace.yaml` sets `minimumReleaseAge: 1440` explicitly (the pnpm 11 default, unchanged).
- `@sentry/nextjs` rolls back from 10.78.0 to 10.77.1. 10.78.0 was published less than a day before it landed, so pnpm 11's `minimumReleaseAge` rejected its 14 `@sentry/*` lockfile entries and failed `pnpm install` in CI. The lockfile is re-resolved, so a few transitive dependencies move to newer patch versions.
- pnpm moves to 11.5.2 (`packageManager`). pnpm 11 rejects packages published less than a day ago and blocks dependency build scripts by default, so `pnpm-workspace.yaml` exempts `@behindthemusictree/*` from `minimumReleaseAge` and sets `allowBuilds: false` for the six dependencies with install scripts (fontawesome, `@sentry/cli`, `esbuild`, `unrs-resolver`), which pnpm 10 never ran either. The lockfile is unchanged.
- pnpm is pinned to 10.33.2 through `package.json`'s `packageManager`, which local pnpm, CI and the Docker build all read, and the dependency overrides move to `pnpm-workspace.yaml`. A newer global pnpm (11+) no longer drops the overrides and rewrites `pnpm-lock.yaml`.
- Bumped `@behindthemusictree/app-kit` and `app-kit-ui` to 22.0.0 and `@behindthemusictree/ui` to 0.7.0. The artist panel now comes from app-kit's `GenreTreeView` (`artistUuid` / `onArtistUuidChange`); the frontend's own artist panel components are removed. Selecting a genre no longer drops `?artist=`.
- The right column (header row and player panel) is now as wide as the detail panel (25.5rem). Bumped `@behindthemusictree/brand` to 12.6.0.
- Bumped `@behindthemusictree/app-kit` and `app-kit-ui` to 20.0.0. Genre and genre-playlist UUIDs are branded types now; ids coming from the tree view are parsed at the boundary.
- Every header button now has the header height (48px). On `/genealogy` the Genealogy button shows its label and the brand pill keeps only the logo; the brand name is never truncated.
- The artist panel now matches the genre panel: content is inset to the panel edge, facts show as a Type / Country / Active list, and Discography, Members and Songs are collapsible sections divided like the genre panel, using brand colours so dark mode works. Bumped `@behindthemusictree/ui` to 0.5.0 (`PanelSection`, `FieldList`, `Chip`).
- Artist panel sections are now separated the same way as in the genre panel: every section, Discography included, has one divider above it, and links sit in the fields list under Type / Country / Active. Bumped `@behindthemusictree/ui` to 0.6.0.

### Fixed

- The `post-merge` / `post-checkout` hooks no longer abort with `ERR_PNPM_ABORTED_REMOVE_MODULES_DIR_NO_TTY` after a pnpm major bump: `confirmModulesPurge: false` lets `pnpm install` rebuild `node_modules` without a prompt.
- Picking an artist while a genre is selected adds a single history entry instead of two, so browser back returns to the genre.
- Changing a genre's parent from the tree's action band no longer returns 404: it sends the genre UUID, not the genre-playlist UUID (app-kit-ui `ChangeParentPopup`, fixed by the app-kit 20.0.0 bump; production still ran 19.0.0). Undoing a main-parent change in the curation panel failed for the same reason and now sends the previous parent's genre UUID. Curation inputs for the main and secondary parents and the genre picker's results are now typed as `GenreUuid`, so a genre-playlist UUID no longer type-checks there.
- Local `pnpm test` and `pnpm lint` no longer pick up code in `.claude/worktrees/` (which mixed two React copies and failed 100+ tests), and the pop-core zoom-controls test no longer times out under a full parallel run.

### Changed

- **Node 26**: the app now builds and runs on Node 26 (Node 20 is end-of-life). `.nvmrc` pins the major, `engines.node` is `>=26 <27` with `engine-strict`, CI reads `.nvmrc`, and the `Dockerfile` uses `node:26-alpine` and installs pnpm with npm because Node 26 no longer bundles Corepack.

### Security

- Patched the open Dependabot alerts: bumped `next`, `@sentry/nextjs`, `vitest` (and `@vitest/*`) and `happy-dom`, and updated the `pnpm-workspace.yaml` overrides for `vite`, `undici`, `fast-uri` and `zod` 4. `zod` 3 (required by app-kit) has no patched 3.x release and stays flagged.

## [3.18.0] - 2026-10-27

### Added

- Creating a genre now centers the tree on it and opens its detail panel.
- **Genealogy page** (`/genealogy`, linked from the header): draws the pipeline's genealogy of music traditions (band fragments, lanes, successions, traditions and their lineage/association links) on a zoomable SVG with a sticky piecewise year axis. Clicking a tradition that is in the genre tree opens the tree on it.
- Curation forms validate the `tradition_id`, `entity_id` and `int` column kinds grow-api now emits.
- The genre detail panel can be hidden and shown from a Maps-style edge tab, which also extends it for admins.

### Changed

- The detail panel is 408px wide with 16px corners and a 48px search pill; the song list panel hides and extends from an edge tab, and hiding it leaves only the video.
- Bumped `@behindthemusictree/app-kit` and `app-kit-ui` to 19.0.0 and `brand` to 12.5.0.
- **Three-column layout**: the genre tree uses `placement="regions"` (left detail panel, center About, right player panel). About starts below the header so it no longer runs under the account pill, and the player panel gets an expand toggle that spans center + right. Only one of About, expanded detail and expanded tracklist is open at a time (the last opened wins). The header row and the player panel share the right column (brand's `--layout-right-w`), with one gutter between them. Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 18.5.2 and `brand` to 12.4.0.
- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 18.4.1: the player panel is back to 22.5rem and follows the brand layout tokens.
- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 18.4.0: the player panel (with its extend-to-detail-panel toggle) now comes from app-kit-ui's `PlayerPanel`, the song-list genre badges sit flush right, and the zoom controls are horizontal by default so the tree no longer overrides them.
- Add a spacing rule (`.claude/rules/spacing.md`, `docs/STYLE_GUIDE.md`): Tailwind scale or brand tokens, no `em` or arbitrary px.
- **One spacing system**: the `:root { font-size: 14px }` override is removed, so the app renders on the browser's default 16px root (about 14% larger; it follows the browser font setting). Tailwind uses the `@behindthemusictree/brand` preset (`gutter`, `header`, `detail-panel`, `player-panel` sizes), and the player panel and the About column are positioned from the brand `--layout-*` tokens instead of px overrides. Bumps `@behindthemusictree/app-kit` and `app-kit-ui` to 18.3.0 and `@behindthemusictree/brand` to 12.2.0, which size everything in rem.
- The About page is a centered column between the detail panel and the player panel (header titled "TheMusicTree", with a "TheMusicTree" button that closes it), the player panel is 360px wide, and the search bar sits 8px from every edge of the genre info panel header.
- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 18.2.1: the Play/Focus action band no longer has doubled vertical padding above and below its icons.
- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 18.1.0: the artist search list keeps the previous results while the next ones load instead of going blank on each keystroke.
- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 18.0.0: songs without a YouTube video show a crossed-out YouTube icon instead of the "No video available" text, and the shared buttons no longer depend on a global `button` rule.

### Fixed

- Buttons without their own background (artist sort pills, link-songs tabs, genre picker "more results", danger-zone buttons, video dialog actions, essential-songs reorder arrows, parent chip remove) no longer render with a dark fill and extra padding from a leftover global `button` rule, which is removed from `globals.css`.
- Links without their own color class inherit the surrounding text color instead of the Vite template's purple; the unused template classes (`.card`, `.read-the-docs`, `.logo`) are removed from `globals.css`.

## [3.17.1] - 2026-10-26

### Changed

- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 17.1.1: genre counts are no longer inflated (genre-tree-view 4.0.0 treats `itemCount` as a subtree total).

## [3.17.0] - 2026-10-26

### Changed

- **Recording renamed to Song**: bumps `@behindthemusictree/app-kit` and `app-kit-ui` to 17.0.0 (needs grow-api >= 13.2.0). The app calls `library/songs`, sends `essentialSongs` and `songs` (assign-genre), and reads the `songs` / `essentialSongs` alias counts. Its own `Recording*` identifiers, files and query keys are now `Song*` (`SongRowActions`, `SongPopups`, `SongVideoDialog`, `LinkSongsDialog`, `useAssignSongGenre`, `ArtistSongs`, `EssentialSongsEditor`). MusicBrainz recording names are unchanged. No behavior change.
- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 16.1.0: segmented view-mode toggle and brand-token dark track sidebar. Removed the unused `trackListName` and `144` Tailwind keys.

## [3.16.0] - 2026-10-26

### Changed

- **One "Search" bar**: artists are searched in the genre tree's search bar (bumped `@behindthemusictree/app-kit` and `app-kit-ui` to 16.0.0), which lists matching genres and artists in two groups; picking an artist opens its page. The separate header artist box is removed.
- **"Songs" everywhere in the UI**: the app supplies its track noun to app-kit through `TrackNounProvider` ("song"/"songs"), and its own strings (player, curation, artist page, about) say "song(s)" instead of "recording(s)" / "track(s)". Bumps app-kit and app-kit-ui to 15.0.0.

### Fixed

- **Extended player panel reaches the zoom controls**: the player's track list no longer stops ~160px above the genre tree's zoom controls; it now extends down to just above them.

### Added

- **Blocking overlay**: while a write runs (move, link, rename, merge, exclude, bulk recording edits, tree drag-reparent…) the whole app, popups and toasts are inert and Escape is ignored. It shows what is happening, then "Refreshing tree…", and an elapsed time after 3 s. A mutation opts out with `meta.blocking: false`.
- **Genre picker**: "Plus de résultats…" button, scrolling to the end of the list and ArrowDown on the last option load the next page of matches, so genres past the first 10 (e.g. "Techno") can be picked. Includes tests.
- **Analytics**: Self-hosted Umami (cookieless), loaded in production only through the `/stats` rewrites so ad blockers don't drop hits. Signed-in admins are excluded. Tracks `genre_select` and `track_play`.
  - Needs `NEXT_PUBLIC_UMAMI_WEBSITE_ID` and `NEXT_PUBLIC_UMAMI_ORIGIN` at build time, set together or not at all.
  - Includes unit tests for `trackEvent` and the `Analytics` component.

### Changed

- **`dev-up.sh` pins its API target**: a staging `GROW_API_ORIGIN` left in `.env.local` no longer blocks startup; the script forces the local API (reported as `ignored_origin_override`). New `--staging` flag starts the app against read-only staging without the local API.
- Bumped `@behindthemusictree/app-kit` and `app-kit-ui` to 13.5.0: genre create/update/delete stay pending until the tree has refetched. The create and rename popups ignore a second submit while saving.
- **Curation names are resolved, not typed**: the admin curation forms no longer ask for a genre or parent name next to its QID (no more "Nom du genre : Required"). Names come from the API's `labels` maps, which now also cover the history. A name is typed only when creating a new node (`label`, "Nom (nouvel item)").
  - Form fields and validation follow the API's `columnSpecs` (kind, optional) instead of frontend-side column lists.
  - The curation genre picker searches every known Wikidata item (`curation/items/`), pruned ones included. Genre assignment pickers still search canonical genres.
  - Requires grow-api with the `columnSpecs` list metadata and the `labels` history map.

## [3.15.1] - 2026-10-26

### Fixed

- A failed genre edit (e.g. a server error when reparenting) now rolls back the change and shows the real error instead of an "Output validation failed" Zod error, via app-kit 13.4.1.

## [3.15.0] - 2026-10-22

### Added

- Umbrella genres are marked in the genre tree (italic labels, badge in the info panel and search results), via app-kit 13.4.0.

## [3.14.0] - 2026-10-22

### Added

- Admin page « À affiner » lists recordings attached to an umbrella genre, each with a picker to give it a precise sub-genre.
- Curation list `umbrella_genres` (« Genres parapluie »), and an « Prioritaire sur » column title for the QID-keyed `genre_precedence`.

### Changed

- Curation list `umbrella_canonical_genres` is now `non_stylistic_genres` (« Appellations non stylistiques »).
- The Move recordings picker no longer offers umbrella genres, which grow refuses as assignment targets.

### Changed

- Bump `@behindthemusictree/app-kit` to 13.0.0 and add `@behindthemusictree/app-kit-ui` 13.0.0, which now provides the styled popups, genre tree, track list sidebar and `genre-tree/styles.css`.
- The genre tree page hides the display-options group with `showDisplayOptions={false}`; the `globals.css` overrides for `GenreTreeView` margin and options are removed.
- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 13.1.0: the genre search bar sits inside the detail panel header (Google Maps style), and pop-core zoom navigation is one breadcrumb centred at the top of the wheel instead of a top-left bar under the search bar. The loading fallback's actions container moves to `left-5 top-5` to match.
- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 13.2.0: the detail panel header no longer repeats the genre name shown in the search bar, the colored header scrolls with the panel, and a hovered wheel label takes its node's color.
- Bump `@behindthemusictree/app-kit` and `app-kit-ui` to 13.3.0: the genre search field holds the Zoom in and Play/Pause buttons for the selected genre, replacing the detail panel's own.

## [3.13.0] - 2026-10-21

### Fixed

- `/favicon.ico` serves the brand icon instead of answering 404.

### Changed

- The About panel is rewritten around TheMusicTree: a short pitch, what you can do, what's next, an open-source section and data credits (Wikidata, MusicBrainz, YouTube); the API link now points at `grow-the-music-tree-api`.
- The About panel stops where the player panel begins while it is visible, and extends to the right edge otherwise (`@behindthemusictree/app-kit` 11.8.0).
- `@behindthemusictree/app-kit` 12.0.0 and `@behindthemusictree/ui` 0.2.0: `ui` is now a peer dependency of app-kit, so the app owns the single installed copy.

## [3.12.0] - 2026-10-20

### Added

- The genre panel shows the genre's English Wikidata short description under its name and a "Source: Wikipedia" link under the summary (app-kit 11.6.0; needs grow-api returning `description` and `summarySourceUrl`).

- `/admin/curation-review` explains each dropped curated item: a sentence built from the pipeline's evidence (what the item is now, when it changed), a "Règle" column naming the dropped rule when it is not the row's own item (e.g. main parent of a genre), and Wikidata page/history links on the QID. Rows reported before the upgrade get a generic sentence per reason (needs grow-api with curation review evidence).

- The genre panel is the admin curation tool: an Edit/Done toggle opens it fullscreen (collapsible to a side panel with the expand button or Escape) to rename, reparent, add secondary parents, edit the summary, reorder essential tracks, link/move/unlink recordings (single or bulk, shift+click range), edit a recording's YouTube video, and alias, exclude or delete a genre. Each action saves immediately with an Undo toast (needs grow-api >= 12.13.0).

### Changed

- About opens as a panel over the genre-tree map (`/?about`) instead of a separate page; `/about` redirects there. Opening it closes the genre detail panel, and selecting a genre closes it.
- Renaming a genre or changing its main parent now has an Undo toast. Alias, Exclude and Delete are confirmed in a dialog and have no Undo. Unlinking a single recording asks for confirmation.
- A move on the genre panel no longer removes the recording optimistically (only an unlink does); the list refreshes after the server answers. A move that cannot be undone (the previous genre has no Wikidata id) shows no Undo (needs grow-api >= 12.14.0).
- `@behindthemusictree/app-kit` 11.7.0; `sonner` is pinned to 2.0.8.

### Fixed

- Opening About keeps the current genre zoom (`/?zoom=…&about`).
- Curation dialogs (move, unlink, link, video) stay open when the server rejects the change; after Alias, Exclude or Delete the panel selects the alias target or the main parent.
- Editing a recording's video updates every cached genre list, not just the open one.
- A failed optimistic update only restores the lists it changed, so it can no longer overwrite a newer edit.
- Switching genre while editing no longer renames or reparents the previous one, and the summary is not overwritten while being typed.
- Shift+click range selection ignores rows that are no longer in the list.
- `/admin/curation-review` no longer shows false explanations: a merged item's facts are attributed to its target, the "indigène de" sentence only appears when the statement is really missing, an item still typed as music genre says so, and a rule merged into its own item is called self-referencing (conflict lists use their French title).

## [3.11.0] - 2026-10-19

### Added

- Admins get a "Curation à revoir" page listing curated Wikidata items the pipeline could not remap (merge conflict, deleted, outside the tree) (needs grow-api >= 12.12.0).

## [3.10.0] - 2026-10-19

### Added

- Admins can launch a `sync` pipeline run ("Réimporter le dernier Gold") that replays the last complete Gold into grow (needs grow-api >= 12.11.0).
- Pipeline runs show the `uploading_artists` and `merging_artists` stages.

### Fixed

- Bump `@behindthemusictree/app-kit` to 11.3.1: clicking a root genre's name in the tree now selects the root, like clicking its chip.

## [3.9.2] - 2026-10-15

### Fixed

- Bump `@behindthemusictree/app-kit` to 11.3.0: the genre detail panel pages recordings by keyset cursor (needs grow-api >= 12.10.0), so big genres such as Blues rock list their tracks again; a failed load shows an error with Retry instead of "—".

## [3.9.1] - 2026-10-15

### Fixed

- Bump `@behindthemusictree/app-kit` to 11.2.0: the genre detail panel pages recordings without a total count, so clicking a genre with a huge subtree no longer 500s on a backend timeout. The `Tracks` title shows no count.

## [3.9.0] - 2026-10-14

### Security

- Resolve open Dependabot alerts: bump `@sentry/nextjs` to 10.76.2 and `vitest`, `@vitest/ui`, `@vitest/coverage-v8` to 4.1.11, and add scoped `pnpm.overrides` for `brace-expansion`, `postcss-selector-parser`, `uuid`, `undici`, `js-yaml` and `esbuild`.

### Added

- **Artist page**: the track list can be sorted by title or by album year (newest first); the queue follows the chosen order.

### Changed

- **Artist page**: « Play all » and playing a track now queue all of the artist's playable tracks, not just the current page. Bumps `@behindthemusictree/app-kit` to 11.0.0. Needs grow-api 12.8.0.
- **Genre tree**: the node actions (Play, Add, overflow menu) now live in the info panel instead of hover toolbars, and the « Toolbar » toggle is gone. Bumps `@behindthemusictree/app-kit` to 11.1.0 (genre-tree-view 2.0.0).
- **Artist links**: placeholder artists (Various Artists, [unknown]…) are shown as plain names instead of links to an empty page.

## [3.8.0] - 2026-10-14

### Added

- **Artist page**: `/artists/<uuid>` shows an artist's type, country and active years, links (official site, Wikipedia, Spotify, MusicBrainz…), current and past members (or the groups they belong to), discography grouped into albums, EPs, singles, live and compilations, and a paginated track list with play-all. Artist names in the genre tree and the player link to it. Bumps `@behindthemusictree/app-kit` to 10.4.0. Needs grow-api 12.6.0, app-kit 10.4.0.
- **Genre tree (pop-core)**: zoom into a root genre from its detail panel — the circle then shows only that genre's subtree, with its pop-side child (e.g. Pop rock for Rock) in the center, or the genre itself without the white disc when it has none; ring genres can be zoomed into again. The zoom lives in `?zoom=<uuid>`, so it survives a reload and can be shared; the canvas back button goes up one level, browser Back returns to the previous zoom, and an unknown or hidden genre in the URL (or one the circle can't center, with several pop-side children) is dropped. Bumps `@behindthemusictree/app-kit` to 9.7.0.
- **Genre tree (pop-core)**: once zoomed in, the current root genre's name is shown in an empty spot on the tree, map-style, so you always know which sector you're in. It follows the zoom and is re-placed when you pan away or zoom too far in or out. Bumps `@behindthemusictree/app-kit` to 9.6.0.
- **Pipeline runs**: the admin imports page shows who started the current run (« Nightly », or « Manuel » with the requesting admin) and how long it took or has been running, plus a paginated history of past runs (kind, origin, status, date — start, or request for a run that never started —, duration) whose page is kept when paging, filtering or overshooting the import history. Needs grow-api 12.4.0.

### Changed

- **Genre tree**: a genre's detail panel now lists all of its recordings (including those without a video or that can't be played), while its playlist — the player queue and track count — holds only playable ones; playing from the panel goes through the playlist. Bumps `@behindthemusictree/app-kit` to 10.2.0.
- **Player**: the loaded recording's details are now validated against the recording schema, so a malformed backend response fails loudly instead of reaching the player.
- **Genre tree (pop-core)**: the genre tree component now decides on its own whether a `?zoom=` genre can be shown; the page no longer duplicates that check. An unknown or non-zoomable genre in the URL is still dropped (without a new history entry), and a search pick outside the current zoom now refocuses the circle. Bumps `@behindthemusictree/app-kit` to 9.7.1.
- **Genre tree (pop-core)**: the page now learns from the genre tree component why the zoom changed, instead of guessing it from the last click or key press: a rejected `?zoom=` is replaced away (no new history entry), and every other zoom change adds one. Bumps `@behindthemusictree/app-kit` to 10.1.0.
- **Genre tree**: each root genre now has a fixed color (Blues/Rock red, Reggae/Dub green, Disco/Funk violet, hip-hop gold, electronic blue, classical brown, jazz mustard…) instead of a hashed one, so no two roots share a color. Bumps `@behindthemusictree/app-kit` to 9.5.0.

### Fixed

- **Genre tree**: playing a recording from a genre's detail panel starts on that recording and queues the rest of the playlist after it in one request, instead of walking the playlist page by page; a recording that isn't in the playlist now shows an error instead of silently playing the first track, and the panel's recordings refresh after the genre is edited. Bumps `@behindthemusictree/app-kit` to 10.4.1. Needs grow-api with `tracks?from=<track uuid>` support.
- **Pipeline runs**: the admin imports run history follows the live run — a launched run shows up right away as queued, then as running, instead of only once it has finished.
- **Genre tree**: genre panels list their tracks again instead of « — » — a MusicBrainz recording without a YouTube video no longer fails the whole page; it is listed as « No video available » and can't be played, and play-all starts on the first recording with a video. Bumps `@behindthemusictree/app-kit` to 10.0.0 (Recording schema). Needs grow-api's `library/recordings/` endpoints.

## [3.7.1] - 2026-10-12

### Changed

- **Pipeline runs**: « Lancer une ingestion complète » asks for confirmation before starting the multi-hour run.

## [3.7.0] - 2026-10-12

### CI

- Deploys: bumped `trigger-coolify-deploy` to v4.4.0 — a Coolify deployment stuck past an hour is cancelled (its build container force-stopped over SSH) instead of blocking every later deploy, and a failed or cancelled deploy posts an alert to the env's Discord status-alerts channel

### Added

- **Pipeline runs**: a pipeline runs panel on `/admin/curation` and `/admin/imports` launches a curation run (« Appliquer la curation », disabled with no pending edit) or a full ingestion (« Lancer une ingestion complète »), follows the run with a per-kind stage progress bar polled every 5 s (queued, per-stage, song upload n/N, applied/done, failed, already applied by the nightly run, cancelled, expired after 30 min without heartbeat) and cancels a queued or running run (« Annuler » → « Annulation demandée… »; a song merge already started finishes); requires grow-api's `pipeline/runs/` endpoints.
- **Curation**: title the new `genre_precedence` list « Priorité entre genres MusicBrainz » under « Matching des chansons ».
- **Tracks**: imported songs show a « View on MusicBrainz » link to their MusicBrainz recording in the track list and genre playlist (app-kit 9.4.0; requires grow-api's `musicbrainzRecordingId`).

### Documentation

- **Docs**: README and CLAUDE.md state TheMusicTree's objective (genre tree to explore and listen to, and a reference classifying all MusicBrainz songs) and the BTMT vs TheMusicTree naming.

### Fixed

- **API**: a dropped connection now shows the network-error popup in every browser instead of « Service temporarily unavailable » (app-kit 9.3.2).
- **API**: a request built wrong on our side (e.g. invalid header) now surfaces as a client error instead of the network-error popup, and is not retried (app-kit 9.3.3).

## [3.6.1] - 2026-10-06

### Security

- **Dependencies**: bump `next` and `eslint-config-next` 16.2.3 → 16.3.8 (fixes App Router Server Components DoS, RSC cache poisoning, middleware-bypass and SSRF advisories), `sharp` 0.34.5 → 0.35.5, and `vitest`/`@vitest/ui`/`@vitest/coverage-v8` 3.2.4 → 3.2.7 (Vitest UI arbitrary file read), and `postcss` 8.5.3 → 8.5.23. Dedupes the lockfile so `nanoid`, `postcss`, `browserslist` and `source-map-js` resolve only to patched versions. Still open: `tinypool` 1.x (pinned by vitest 3; its fixes need vitest 4) and dev-only `brace-expansion`/`braces` under eslint.

### Fixed

- **API**: bump `@behindthemusictree/app-kit` 9.3.0 → 9.3.1 so GET/HEAD requests retry twice on network-level failures (e.g. `ERR_CONNECTION_CLOSED` from a stale browser↔Cloudflare connection) instead of surfacing the connectivity popup.

## [3.6.0] - 2026-10-06

### Changed

- **Admin curation**: admin pages share a nav (Curation, Genre review, Root review). The curation index groups the 18 lists by intent (Racines, Parenté, Exclusions, Libellés, Régional, Matching des chansons) under readable French titles with their entry counts; a list the frontend doesn't map yet shows under "Non classées". Requires grow-api's per-list `count`.
- **Admin curation list editor**: a list page shows genre names instead of QIDs (an "Afficher les QID" toggle shows them), French column titles, a search box, sorting by key or last edit, and stacked cards on mobile. Adding or editing an entry opens a form (full screen on mobile) with a genre picker that searches canonical genres by name, or takes a QID / `LOCAL:slug` typed as is. Requires grow-api's `q`/`ordering` filters and `labels` on the entries endpoint.
- **Admin curation genre rules**: `/admin/curation/genre/<QID or LOCAL:slug>` lists every curation rule about a genre, grouped by list, with edit buttons and an "Ajouter une règle pour ce genre" form prefilled with the genre. Reach it from the curation index's genre search, from any genre shown in a list, or from the "Règles de curation" link on genre-review and root-review cards. Requires grow-api's `curation/rules/` endpoint.
- **Admin curation history**: `/admin/curation/history` (in the admin nav as "Historique") lists every curation edit, newest first: date, author ("pipeline" for automated runs), action, list, and the changed columns as old → new. It filters by list, entry (each row's "Historique" link) or genre; a genre's rules page shows its 5 latest edits. Requires grow-api's `curation/history/` endpoint.
- **Admin imports**: `/admin/imports` (in the admin nav as "Imports") shows the latest pipeline import of each kind (canonical tree, regional tree, songs, unresolved genre tags) with how long ago it ran, its timestamp and counts ("never" until a kind is first imported), and the paginated import history, filterable by kind. Requires grow-api's `pipeline/imports/` endpoints.
- **Admin curation sync status**: the curation pages replace the static "next pipeline run" banner with when the pipeline last applied the lists and how many edits are still pending; entries edited since that run carry an "En attente" badge.
- **Player panel**: the player (video + track list) is now a dark panel at the top right of the tree view, matching the genre details panel (280px, under the header, clear of the zoom controls). Its header shows the current track title, the track-list toggle, and a close button; closing keeps playback running and the panel reopens on the next track.
- **Genre details panel**: tracks now show a play/pause button on hover, left of the title (always visible on the current track); clicking the row text no longer starts playback (app-kit 8.4.0).
- **Genre tree**: loads faster, since the full canonical playlist list is now fetched as parallel 100-item pages (grow-api's max) instead of one page after another (app-kit 8.4.1).
- **Genre tree outline view**: the genre details panel now opens on the left, and the list shifts right so it stays visible (app-kit 8.4.4).
- **Genre tree**: the zoom/fit controls are now laid out horizontally (app-kit 8.5.0).
- **Genre tree**: branches are drawn at 1/6 of the height of the genre they lead to, instead of hairlines, in the tree and wheel views (app-kit 9.1.1).
- **Genre tree**: Genreless no longer appears in the wheel views; the outline lists it apart from the genre tree (app-kit 9.2.0).
- **Genre tree**: top-level genres created by an import and not yet accepted in Root review are hidden, with their subtrees, from the wheel, pop-core and outline views; the stacked view still shows them. The pop-core/outline toggle also ignores them when looking for the Mainstream Pop root (app-kit 9.3.0; requires grow-api's `isUnacceptedRoot`).
- **Dev**: `scripts/dev-up.sh` also writes its `key=value` result lines to `.dev-up.status` (git-ignored), so the last run's outcome can be read back if the terminal output is lost.
- **CI**: a new `pnpm typecheck` step (`next typegen && tsc --noEmit`) type-checks test files too, which `next build` skips; the test type errors it surfaced are fixed.

### Fixed

- **Player panel**: with the track list open, the panel now fills the available height instead of shrinking to fit a short list.
- **Player**: YouTube videos that can't be played (embedding disabled, error 150; private; removed; still processing; region-blocked) are flagged instead of breaking playback. They show greyed out with their reason in the genre details panel and the track-list sidebar, can't be played, and auto-advance skips them; a YouTube error during playback moves on to the next playable track (app-kit 9.1.0). Uses grow-api's `youtubeUnplayableReason`; until grow-api sends it, every track stays playable.
- **Genre tree**: clicking inside the genre details panel no longer pans the tree underneath it (app-kit 9.0.1).
- **Genre tree**: if one page of the canonical playlist list comes back empty, the tree now shows a clear load error instead of crashing with a `TypeError` (app-kit 8.4.2).
- **Genre tree**: no more 502s on `/api/grow-proxy/genre-playlists` when loading the tree. Page requests now go out at most 4 at a time instead of all 17 at once; the burst was OOM-killing the server (app-kit 8.4.3).
- **Player panel**: the track-list toggle and close buttons in the header now show their icons. A global `button` padding rule was squeezing them out.

### Performance

- **Genre tree**: loads in one request instead of ~18 paginated ones (app-kit 9.0.0). The full canonical playlist list now comes from grow-api's cached `genre-playlists/tree/` endpoint (grow-api 11.1.0+).

## [3.5.0] - 2026-10-01

### Added

- **Curation admin** (`/admin/curation`, linked from `/admin`): lists grow-api's pipeline curation lists, and `/admin/curation/<list>` is a generic table editor (add, edit, delete rows) driven by each list's registry columns, with `exclude_other_parents` as a checkbox and API validation errors shown inline under the row. A banner notes that changes apply on the next pipeline run.
- The `/api/grow-proxy` route now forwards `PATCH`.
- **Genre panel tracks**: bumped `@behindthemusictree/app-kit` to 8.3.0. The genre details panel lists the genre playlist's tracks with infinite scroll, and clicking one plays the genre playlist starting from that track.
- Bumped `@behindthemusictree/app-kit` to 8.3.1: the genre panel's track rows no longer pick up the global `button` styles (dark rounded blocks with unreadable text).

### Changed

- Every Vitest test now gets an in-memory `localStorage` stub from `vitest.setup.ts`, so tests rendering `<Providers>` no longer need their own.
- Bumped `@behindthemusictree/app-kit` to 8.1.1 (genre-tree-view 1.9.1): the pop-core wheel's zoom controls now float in a bottom-right overlay instead of the actions row.
- The app version no longer overlays the bottom-left corner of every page (it covered the genre tree); it is shown only on `/about`.
- **Genre tree search**: bumped `@behindthemusictree/app-kit` to 8.2.0 (genre-tree-view 1.11.0) for a Google Maps-style search bar. The pill-shaped bar sits first in the action row and shows the selected genre's name; its single ✕ clears the text, closes the details panel and deselects the node. The panel header no longer has its own ✕, the panel opens just below the bar instead of under it, and typing keeps the panel open until a new result is picked.

### Fixed

- **Genre tree search**: bumped `@behindthemusictree/app-kit` to 8.2.1 — the result rows and the ✕ no longer render as black blocks (the global `button` background in `globals.css` overrode them).
- **Genre tree stacked view** (via app-kit 8.1.2/8.1.3, pulled by the 8.2.0 bump): wheel and one-finger touch over a tree scroll the list instead of zooming it (Ctrl/Cmd+wheel still zooms); the first card no longer sits under the actions row; a horizontal trackpad swipe pans the tree instead of triggering macOS back-navigation; a pinch zooms the tree instead of scrolling the page.

## [3.4.0] - 2026-09-30

### Added

- **Genre tree**: the genre info panel lists the genre's modifications (renames, moves, creation, …), newest first, with the actor's pseudo or "Pipeline", from grow-api's `GET /v1/genres/{uuid}/history/`.

**Deploy note**: requires grow-api with `actorPseudo` in the history payload (grow-api PR #158). Release grow-api first, or the panel shows "Could not load modifications." for every genre.

### Fixed

- **Genre wheel**: bumped `@behindthemusictree/app-kit` to 8.1.0, whose genre-playlists hook filters the canonical tree with `treeName=canonical` — grow-api v10 replaced the `allowsMultiplePrimaryParents` filter, so the old query no longer restricted the wheel to canonical genres.

## [3.3.0] - 2026-09-30

### Added

- **App version**: `package.json` version is shown discreetly at the bottom-left of the main view (injected as `NEXT_PUBLIC_APP_VERSION` from `next.config.ts`, so the About page version is now populated too).
- **Dev**: `scripts/dev-up.sh` starts the local grow-api (restoring prod data when its DB is empty), then the web server on a free port, from any worktree. The `launch` skill now runs it.

### Changed

- Bumped `@behindthemusictree/app-kit` to 8.0.1 to align with grow API v8.3.3: album artists now parse (`albumArtists`), and a genre can be reparented to root (`parent: null`).

### Improved

- **Genre tree reloads**: `/api/grow-proxy` forwards `If-None-Match` and passes the API's `ETag` (with `Cache-Control: private, no-cache`) and `304` responses through, so a full page load revalidates the genre tree instead of re-downloading it.
- **Admin link**: a discreet link on the About page opens `/admin` with client-side navigation, keeping the loaded genre tree in memory.

### Removed

- Dead Spotify/user API code (`src/api`, Spotify schemas, `api-auth-spotify`, `spotify-required-cache`) and the `@api/*` alias; the API no longer serves those endpoints.

### Fixed

- **Genre wheel**: bumped `@behindthemusictree/app-kit` to 8.0.2, whose genre-playlists hook requests only the canonical tree (`allowsMultiplePrimaryParents=false`), so parentless regional genres no longer show up as extra roots.

### Documentation

- **Branching**: `fix/*` and `chore/*` are not strict Gitflow and branch protection now rejects them for PRs to `develop`; bug fixes and CI/tooling/maintenance work use `feature/*`.

## [3.2.1] - 2026-09-29

### Changed

- **Deploy**: `build-and-deploy.yml` builds the image on GitHub-hosted runners, pushes it to GHCR (`ghcr.io/behindthemusictree/gtmt-front`, `staging` / `prod` tags), and triggers the Coolify deploy, instead of Coolify building from git on the VPS. `NEXT_PUBLIC_*` build args come from org-level GitHub variables.

### Removed

- **Deploy**: Coolify PR preview deployments (and their docs).

## [3.2.0] - 2026-09-28

### Changed

- **Genre tree**: playing a genre starts after its first 100 tracks load, and the queue loads more as you near the end or scroll the sidebar (app-kit 8.0.0)
- **Dev**: the committed `.env` targets a local grow-api (`http://127.0.0.1:8001`) instead of staging, so admin sign-in works out of the box with the dev Google client; staging is an opt-in override in `.env.local`
- **Docs**: `AGENTS.md` says how to start and health-check the local grow-api

### Fixed

- **Dev**: `pnpm dev` binds and prints `localhost` instead of `127.0.0.1`, so opening the printed URL no longer fails admin sign-in with Google `redirect_uri_mismatch`

## [3.1.0] - 2026-09-28

### Added

- **Admin**: root review page (`/admin/root-review`) listing top-level genres the pipeline flagged as unaccepted roots, each with its Wikidata link and an "Accept as root" button; the admin page links to it with a pending count
- **Genre tree**: header toggle between the pop-core wheel and an outline (nested list) view (`@behindthemusictree/app-kit` 7.0.1 → 7.0.2)

## [3.0.2] - 2026-09-28

### Fixed

- **Genre tree**: the tree now fills the full screen instead of starting below a band holding the search and Rotation/Toolbar buttons, which now float top-left over the tree (`@behindthemusictree/app-kit` 7.0.0 → 7.0.1).

## [3.0.1] - 2026-09-27

### Changed

- **Genre tree**: `@behindthemusictree/app-kit` 6.0.0 → 7.0.0. Selecting a node (notably in the Outline view) opens the detail panel without lag: only the two affected rows re-render, the panel loads the lean genre overview (grow-api v8.0.0) and prefetches it on hover.

## [3.0.0] - 2026-09-27

### Changed

- **Dependencies**: `@behindthemusictree/app-kit` 5.1.2 → 6.0.0. The genre tree no longer expects archived-track fields, which grow never used.
- **Deployment**: The grow-api address is now the runtime var `GROW_API_ORIGIN`, an origin without a path (e.g. `https://grow-api.themusictree.org`). The API contract version (`v1`) is a constant in the code, not configuration. The server now fails at boot if `GROW_API_ORIGIN` is missing, instead of quietly falling back to staging.

### Removed

- **Deployment**: `NEXT_PUBLIC_GTMT_API_ROOT_SEGMENT` and `NEXT_PUBLIC_GROW_BACKEND_BASE_URL` are no longer read. Set `GROW_API_ORIGIN` before deploying this release.

### Fixed

- **Genre tree**: When loading the genre tree fails in the pop-core view, the page no longer crashes with a misleading "no Mainstream Pop root" error; the failed request is reported as it happened.

## [2.8.0] - 2026-09-26

### Changed

- **Genre name review**: `/admin/genre-review` now shows each name conflict as a group — the genre that already held the name next to every genre flagged against it, each with its parent and Wikidata link. Any name in the group can be edited inline, and one **Validate** saves the group: renamed genres get their new name, unchanged ones keep theirs, and the group leaves the list (the next import won't flag them again). A rejected name shows its error under that genre. The `/admin` link counts groups instead of genres.

### Fixed

- **Genre tree**: Creating or renaming a genre with a name that's already taken now shows the error in the popup, which stays open with the typed name and parent, instead of closing silently.
- **Genre name review**: The conflict list is now validated against a schema, so a malformed grow-api response fails loudly instead of rendering broken rows.

## [2.7.0] - 2026-09-26

### Added

- **Genre name review**: New admin-only page, `/admin/genre-review`, linked from `/admin` with a count. It lists the genres the import flagged with a name conflict, i.e. a name already taken by another genre, and lets an admin rename each one; a renamed genre drops off the list. Signed-out visitors are redirected to `/admin`.

### Changed

- **Google sign-in setup docs**: `docs/frontend-auth.md` now walks through the Google Cloud Console
  step by step with the exact value for every field. It uses one OAuth client per environment
  (`gtmt-front dev|staging|production`), and the dev client registers the callback for localhost
  ports 3000–3009, so parallel worktrees can sign in. Local dev now uses the dev client with a local
  grow-api instead of the staging client.
- **Env vars**: Validated by Zod schemas (`src/lib/env.ts` for build-time `NEXT_PUBLIC_*`,
  `src/lib/env.server.ts` for server runtime vars). A missing or invalid value fails `next build` /
  server boot with a message naming it, instead of a 500 on first request. `next.config.js` →
  `next.config.ts`. Local setup now uses the standard Next.js cascade: committed `.env`
  (non-secret defaults, staging grow-api) plus a personal `.env.local` from `.env.example`.
  Removed the `env/` presets, `verify-env`, `dev:local`/`dev:remote` and their scripts. The
  Dockerfile now forwards `NEXT_PUBLIC_AUDIOMETA_URL` as a build arg and drops stale Spotify/Google
  args; `.dockerignore` excludes `.env*` so local env files never reach the image.

## [2.6.0] - 2026-09-24

### Added

- **Admin Google sign-in**: A hidden `/admin` page signs the owner in with Google via Auth.js v5
  (`next-auth@5`). Sign-in is accepted only when grow-api's `auth/me/` reports the `admin` role; the
  Google ID token stays in the encrypted session cookie and is refreshed server-side before expiry.
  The grow-api proxy now answers anonymous writes with `401 authentication_required` without
  calling grow-api, and forwards the admin's ID token as `Authorization: Bearer`. Genre tree write
  controls are hidden unless signed in as admin. New server-only env vars: `AUTH_SECRET`,
  `AUTH_GOOGLE_ID`, `AUTH_GOOGLE_SECRET`, `AUTH_TRUST_HOST`. See `docs/frontend-auth.md`.

- **Dev tooling**: Added `post-checkout`/`post-merge` git hooks (`.githooks/`, wired up via a
  `prepare` script that sets `core.hooksPath`) that automatically run `pnpm install` whenever a
  checkout or merge changes `pnpm-lock.yaml`, so a stale local `node_modules` no longer silently
  drifts from the versions pinned in `package.json`.
- **Dev tooling**: Added a `launch` Claude Code skill (`.claude/skills/launch/`) documenting how
  to start the dev server, including required env setup and the companion TheMusicTreeAPI
  backend dependency.
- **Dev tooling**: Installed [graphify](https://pypi.org/project/graphifyy/) to generate a local
  knowledge graph of the codebase for Claude Code. Adds `post-commit`/`post-checkout` hooks
  (`.githooks/`) that auto-rebuild the graph, a `.gitattributes` merge driver for conflict-free
  `graph.json` merges, and gitignores the regenerated `graphify-out/` output directory.
- **Dev tooling**: Wired graphify into Claude Code (`AGENTS.md` section + `.claude/settings.json`
  PreToolUse hooks) so it queries the knowledge graph before raw file searches.

### Changed

- **Dependencies**: Bumped `@behindthemusictree/app-kit` to `4.11.0`.
- **Grow-api proxy consolidation**: `grow-the-music-tree-api` is consolidating its two backend
  identities (`system` full-access, `prototype` read-only) into just `system`, so this frontend no
  longer needs two proxy routes either. Removed `src/app/api/grow-prototype-proxy/[...path]/route.ts`
  and `getGrowPrototypeBackendBaseUrl()` — `/reference-genre-tree` and
  `/prototype/reference-genre-tree` now both go through `/api/grow-proxy` (`GTMT_API_KEY`).
  `/prototype/*`'s read-only behavior is unchanged; it's now purely a frontend UI flag
  (`isPrototypeRoute`/`readOnly`) with no backend identity behind it. Removed
  `GTMT_PROTOTYPE_API_KEY` from env examples and deployment docs. See
  [docs/prototype-mode.md](docs/prototype-mode.md).
- **Header**: Simplified the global header — removed the hamburger dropdown menu (replaced with
  a direct About icon link), removed the "Prototype demo" nav item and the genre view mode toggle
  buttons, pointed the home link at the prototype reference genre tree route, and added a
  TheMusicTree brand mark link to the right of the header.
- **Header**: Moved the logo/app-name link, About icon, and TheMusicTree brand mark link into a
  single group at the top-right of the header (previously split between top-left and top-right).
- **Single genre tree route**: Collapsed `/reference-genre-tree` and
  `/prototype/reference-genre-tree` (and `/prototype`) into a single, always read-only genre tree
  page served directly at `/`. The old URLs now 404 — there is no redirect or compatibility route.
  Removed the "reference"/"prototype" naming and the frontend-only `isPrototypeRoute` distinction
  from routing, view-mode state, the header logo link, `PATHS`, and the `data-page` attribute
  (now `"genre-tree"`). Deleted `docs/prototype-mode.md` and `docs/pages/home.md`; renamed
  `docs/pages/reference-genre-tree.md` to `docs/pages/genre-tree.md`.

### Fixed

- **Genre tree pop-core fallback removed**: `GenreTreePage` no longer silently falls back to the
  "stacked" view when the loaded genre tree has no "Mainstream Pop" root while "pop-core" is
  selected — it now throws immediately instead, per the project's fail-fast convention, so the
  missing root surfaces rather than being masked by a different view.
- **Genre tree error boundary**: Added `src/app/(app)/error.tsx` so the fail-fast throw above (and
  any other render-time error under `/`) is caught by a route-level error boundary instead of
  falling through to Next.js's default crash screen. Reuses the existing `InternalErrorPopup`
  (`ErrorCode.CLIENT_INTERNAL_ERROR`) for a consistent, non-leaking user-facing message and reports
  the underlying error to Sentry.
- **Header**: Removed the asymmetric `pr-4` padding on the collapsed brand-mark pill in
  `AppHeader` — it was sized for the `APP_NAME` label, which is hidden below the `xl` breakpoint,
  leaving visible empty space to the right of the logo icon on collapsed (non-`xl`) viewports.
- **Header**: Marked the app logo `<Image>` in `AppHeader` as `priority` — Chrome DevTools flagged
  it as the Largest Contentful Paint (LCP) element and recommended eager loading since it's always
  above the fold.
- **Genre tree default view mode**: The reference genre tree page (`/reference-genre-tree`) now
  defaults to the "pop-core" view mode instead of "stacked", matching the prototype route.
  `GenreTreeView`'s own fallback to "stacked" (when the loaded tree has no "Mainstream Pop" root)
  still applies. Added tests enforcing the pop-core default on both routes.
- **Genre tree display options**: Hid `GenreTreeView`'s "Rotation"/"Toolbar" display-options
  toggle group (no prop exists to disable it) on the reference and prototype genre tree pages —
  it isn't meant to be user-facing here and was rendering underneath the floating header pill.
- **Player**: The track list sidebar now renders inline inside the player panel (via
  `TrackListSidebar layout="inline"`) instead of as a separate overlay panel, and the player
  was widened to accommodate it.
- **Dependency maintenance**: Bumped `@behindthemusictree/app-kit` to `4.10.0` (from `4.5.3`), and
  `@behindthemusictree/brand` to `12.0.0` (from `11.6.0`) to match the version app-kit now pulls
  transitively. `4.10.0` bumps app-kit's own `@behindthemusictree/genre-tree-view` catalog pin to
  `1.6.0` and removes the (unused-here) `GenreDetailPanel` export in favor of `GenreTreeView`'s
  `renderExtraDetails` render prop; no consumer-facing change for this app.
- **Dependency maintenance**: Bumped `@behindthemusictree/app-kit` to `4.5.3` (from `4.5.2`) —
  app-kit's own release process moved to PR-based release/hotfix flow; no consumer-facing
  behavior change.

- **Genre tree loading skeleton mismatch**: `GenreTreePage`'s `next/dynamic` fallback (shown
  while the `GenreTreeView` chunk itself is still downloading) uses app-kit's `GenreTreeViewSkeleton`,
  reading `resolvedViewMode` from `GenreTreeViewModeProvider` so it renders the same skeleton
  shape (stacked vs. wheel/pop-core) `GenreTreeView` shows once mounted — including during SSR,
  since `@behindthemusictree/app-kit` now ships a deterministic (SSR-safe) wheel skeleton, so the
  fallback no longer needs to force "stacked" until after hydration. It's also wrapped in the
  same flex layout `GenreTreeView` uses around its own skeleton, so the wheel skeleton no longer
  visibly resizes between its first (dynamic-loading) and second (mounted, still-loading) render.
  Previously it always rendered the stacked/linear skeleton first, causing a visible shape swap
  and resize on routes that default to the wheel/pop-core view.

- **Genre tree reference pages**: Removed an unwanted top margin above `GenreTreeView` on
  `/reference-genre-tree` and `/prototype/reference-genre-tree`.

- **Genre tree Wheel/Pop-Core rendering**: Bumped `@behindthemusictree/app-kit` to `4.5.1`, which
  adds a polar-layout radial loading skeleton for the Wheel and Pop/Core tree views (replacing the
  linear skeleton while those views load) and defaults `GenreTreeView` to the Pop-Core Wheel view
  instead of Stacked, falling back to Stacked when the loaded tree has no "Mainstream Pop" root. It
  also bumps app-kit's own `@behindthemusictree/genre-tree-view` dependency to `1.1.1`, which fixes
  wheel root sectors being sized disproportionately to their node count, uncrops the Pop/Core "fit
  to frame", curves connecting links along the wheel's rings instead of cutting straight chords,
  and corrects Pop/Core's outer-circle nesting and canvas sizing around deep core branches. (Both
  further bumped to `4.5.2`/`1.1.2` above.)

- **Player UI**: Replaced the in-house player bar (progress bar, play/pause/next/previous
  controls, volume slider) with a minimal floating YouTube video panel docked to the
  bottom-right of the viewport, relying on the embedded YouTube player's own controls.

- **Genre tree Pop/Core crash**: Bumped `@behindthemusictree/app-kit` to `4.5.2` (from `4.5.1`),
  which fixes `GenreTreeView` crashing when Pop/Core is the active view and the loaded data has no
  "Mainstream Pop" root — the fallback to Wheel view is now applied synchronously during render
  instead of only in a `useEffect`, which ran too late to prevent
  `GenrePlaylistTreeWheelRadialPopCore` from mounting and throwing. It also bumps app-kit's own
  `@behindthemusictree/genre-tree-view` dependency to `1.1.2` (from `1.1.1`), which fixes toolbar
  hover-label/button colors and contrast to match node labels, and glues the pop subtree to the core
  circle in the Pop/Core radial layout.

- **Genre tree Pop/Core loading skeleton**: `GenreTreePage` no longer falls back to the Stacked
  skeleton while genre playlists are still loading — it now keeps the Pop/Core view mode active
  during loading and only falls back to Stacked once loading has finished and the loaded tree is
  confirmed to have no "Mainstream Pop" root.

- **Genre tree hydration mismatch**: `GenreTreeView` is now loaded client-only (`next/dynamic`
  with `ssr: false`) on `GenreTreePage`, avoiding a React hydration error caused by
  `GenreTreeWheelSkeleton`'s trig-based SVG coordinates differing by a trailing float digit
  between server (Node) and client (browser) rendering.

### Removed

- **Grow-api proxy API key**: The proxy no longer sends `X-API-Key`, and the `GTMT_API_KEY` env var
  is gone. grow-api only accepts that key on its pipeline import endpoints; admin writes use the
  forwarded Google ID token.

- **Prototype-mode banner**: Removed `PrototypeModeBanner`, the fixed bottom banner that read
  "You're viewing the prototype demo tree — browsing only, changes aren't saved."

- **Genre tree "Wheel" view-mode toggle**: Removed the "Wheel" button from `AppSubheader`'s
  Stacked/Wheel/Pop-Core toggle, leaving Stacked and Pop-Core. The reference tree now defaults to
  "Stacked" instead of "Wheel".

## [2.5.0] - 2026-08-28

### Changed

- **Genre tree view-mode toggle**: The Stacked/Wheel/Pop-Core toggle moves out of `AppHeader` into a
  new `AppSubheader` component, rendered as its own row below the header (still only on
  `/reference-genre-tree` and `/prototype/reference-genre-tree`). The toggle's dark pill background
  is also dropped so the buttons sit directly on the page, matching the "Wheel"/"Pop/Core" contrast
  fix bundled with the move.

- **Default genre tree view modes**: The root `/` route now redirects to the prototype demo tree
  (`/prototype/reference-genre-tree`) instead of the real reference tree. The prototype tree now
  defaults to the "Pop/Core" view mode (falling back to "Stacked" if the loaded tree has no
  "Mainstream Pop" root); the reference tree now defaults to "Wheel" instead of "Stacked".

- **Prototype-mode banner**: `PrototypeModeBanner` moves from fixed to the top of the viewport to
  fixed to the bottom.

### Fixed

- **Genre tree view-mode toggle**: The Stacked/Wheel/Pop-Core toggle previously shared a single
  view-mode state across `/reference-genre-tree` and `/prototype/reference-genre-tree`, so
  switching the view on one route also changed it on the other. `GenreTreeViewModeProvider` now
  keys its state by route (reference vs. prototype) so the two trees drive the toggle
  independently.

- **Genre tree fetch errors**: Bumped `@behindthemusictree/app-kit` to `4.4.3`, which makes
  `TreePerRoot`/`TreeWheel` show an error popup when their fetch's `onError` fires, instead of
  only `console.error`-ing — a backend validation failure (e.g. a `ZodError` from a missing or
  null field) previously failed silently with no visible feedback. It also relaxes
  `durationInSec`/`durationStrInHourMinSec` in the criteria-playlist detailed schema to
  `nullable().optional()`, so tracks without duration data no longer fail validation of the whole
  playlist detail response — this paired with a backend fix
  (`grow-the-music-tree-api` PR #52) for a serializer downcast bug that was rendering
  `youtube_video_id` as `null`.

- **Pop/Core toggle on the prototype tree**: Bumped `@behindthemusictree/app-kit` to `4.4.2`, which
  makes `useListFullGenrePlaylists` follow pagination (`next`) until the full result set is
  collected, instead of assuming a single `pageSize: 1000` request returns everything. The
  prototype tree has 1101 nodes, well past grow-api's `PAGINATION_PAGE_SIZE_MAX` of 100, so the
  "full list" fetch was silently truncated to the first 100 nodes — `hasMainstreamPopRoot` then
  reported `false` even though the tree genuinely has a "Mainstream Pop" root, leaving the
  "Pop/Core" toggle permanently disabled on `/prototype/reference-genre-tree`.

- **Prototype demo tree**: Bumped `@behindthemusictree/app-kit` to `4.4.1`, which namespaces the
  `"reference"`-scope genre-playlist query key by backend base URL. Previously the real reference
  tree (`/reference-genre-tree`) and the prototype/demo tree (`/prototype/reference-genre-tree`)
  shared a single react-query cache entry despite hitting different backends, so navigating
  between them within the 60s stale-time window served stale data — this is what made clicking
  "Prototype demo" appear to do nothing.

### Added

- **Genre tree "Pop/Core" view mode**: Bumped `@behindthemusictree/app-kit` to `4.4.0`, which adds a third `"pop-core"` `GenreTreeView` mode rendering a radial view rooted at a "Mainstream Pop" node. `AppHeader.tsx`'s Stacked/Wheel toggle group now has a third "Pop/Core" button, always rendered but disabled (with a tooltip) when the loaded tree has no "Mainstream Pop" root. `GenreTreePage.tsx` computes this via app-kit's exported `hasMainstreamPopRoot` helper against the same `useListFullGenrePlaylists` data `GenreTreeView` fetches internally (shared react-query cache, no extra request), and pushes the result into `GenreTreeViewModeProvider`'s context (new `canShowPopCore`/`setCanShowPopCore`) so `AppHeader.tsx` can read it without new prop-drilling.
- **Genre tree view-mode toggle**: The Stacked/Wheel/Pop-Core toggle group in `AppHeader.tsx` now also renders on `/prototype/reference-genre-tree`, not just `/reference-genre-tree` — it previously only checked the live route, so the prototype page had no way to switch view modes.

## [2.4.0] - 2026-08-27

### Added

- **Prototype/demo mode**: Added a read-only `/prototype/reference-genre-tree` demo tree, backed by a second static-key `grow-the-music-tree-api` identity (`GTMT_PROTOTYPE_API_KEY` server-only env var, proxied via new `src/app/api/grow-prototype-proxy/[...path]/route.ts`). `src/components/features/genre-tree/GenreTreePage.tsx` is now shared by both the live and prototype reference-tree pages, passing `readOnly` through to `@behindthemusictree/app-kit@4.3.0`'s `GenreTreeView` (bumped from `4.2.0` for its new `readOnly` prop, which hides write-action UI) so prototype visitors can browse but not edit. `src/lib/prototype-mode.ts`'s `isPrototypeRoute` drives a persistent `PrototypeModeBanner` and picks the right backend base URL for the track player/library in `src/app/providers.tsx`. See [docs/prototype-mode.md](docs/prototype-mode.md).

### Changed

- **Playback**: Reference-tree track playback no longer depends on `hear-the-music-tree-api` at all. It previously fetched a downloaded audio file via `libraryEndpoints.reference.uploaded.download()`, which never actually worked against `grow-the-music-tree-api` (that backend has no audio storage). Tracks now play through an embedded YouTube video instead: `useLoadTrack()` fetches track metadata from `grow-the-music-tree-api`'s new `reference/library/youtube` endpoint and loads it into `@behindthemusictree/app-kit`'s player as a `"youtube"`-kind `PlayerTrack`. The player footer now renders app-kit's `PlayerVideoSurface` above the transport bar whenever a track is loaded, and `Player.tsx`/`ProgressBar.tsx` drive playback through the new `mediaController` API instead of reading/writing an `HTMLAudioElement` directly. A track with no `youtube_video_id` set surfaces a clear load error instead of silently failing.
- **Reference genre tree**: Wired up the genre rename popup (`GenreRenamePopup`, `useUpdateGenre`'s `renameGenre`) via app-kit's now-required `handleGenreRenameAction`.
- **`grow-proxy` route**: Dropped the redundant `reference/` URL segment from the proxy's upstream path, matching `grow-the-music-tree-api` dropping the same prefix from all its routes.
- **`@behindthemusictree/app-kit`**: Bumped `1.3.0` → `3.0.0`. `trackList.uploadedTracks` is renamed to `trackList.tracks` throughout `Player.tsx` and `AutoAdvance.tsx`, matching app-kit's generic-`Track` rename.
- **`@behindthemusictree/app-kit`**: Bumped `3.0.0` → `4.0.0`, matching app-kit's `TrackListSidebar`/`TrackItem`/`TrackListProvider`/`GenreTreeView` becoming generic over `T extends TrackBase`. `TrackListSidebar` no longer takes `getBackendBaseUrl`. `TrackListProvider` now requires `schema`, `listEndpoint`, and `listQueryKey` props, passed as `YoutubeTrackDetailedSchema` and `libraryEndpoints`/`libraryQueryKeys`'s `reference.youtube.list(page)` in `providers.tsx`. `GenreTreeView` now requires a `criteriaPlaylistDetailedSchema` prop, passed as `makeCriteriaPlaylistDetailedSchema(YoutubeTrackDetailedSchema)` in `reference-genre-tree/page.tsx`.
- **`@behindthemusictree/app-kit`**: Bumped `4.0.0` → `4.0.1`, picking up the fix making `criteria`/`updatedOn` nullable on criteria playlists.
- **`@behindthemusictree/app-kit`**: Bumped `4.0.1` → `4.0.2`, picking up the fix validating `useLoadExampleTreeGenre`'s `tree/load-example` mutation response against its actual `{ message: string }` shape instead of `CriteriaDetailedSchema`, which previously logged an output-validation error on every call even though the import succeeded server-side.
- **`@behindthemusictree/app-kit`**: Bumped `4.0.2` → `4.1.0`, picking up `GenreTreeView`'s new optional controlled `viewMode` prop. The Stacked/Wheel toggle previously rendered inside `GenreTreeView`'s own actions bar; it now moves up into the global `AppHeader`, shown only on `/reference-genre-tree`. A new `GenreTreeViewModeProvider` context (wrapping `AppContent`) shares the current `viewMode` between `AppHeader` and the `reference-genre-tree` page.
- **`@behindthemusictree/app-kit`**: Bumped `4.1.0` → `4.2.0`, which now re-exports `@behindthemusictree/genre-tree-view`'s stylesheet at the `@behindthemusictree/app-kit/genre-tree/styles.css` subpath. `layout.tsx`'s stylesheet import switches to that subpath.

### Fixed

- **Backend/AudioMeta URLs**: Fixed a runtime crash on staging (breaking Sentry init) where `getBackendBaseUrl()` threw on a missing `NEXT_PUBLIC_HTMT_API_ROOT_SEGMENT` even though the Coolify-set `NEXT_PUBLIC_BACKEND_BASE_URL` override made it unnecessary. The override is now checked first in both `getBackendBaseUrl()` and `getAudiometaUrl()`, matching `hear-the-music-tree-frontend`'s already-migrated pattern.
- **Coolify deploy**: Fixed staging/production deploys always rolling back because Coolify's post-deploy healthcheck runs `curl`/`wget` inside the container, and the `node:20-alpine` runner had neither available. Installed `curl` in the runner stage of `Dockerfile`.
- **Coolify deploy**: Fixed the healthcheck still failing (`Connection refused`) after the `curl` fix above, because Docker auto-sets `$HOSTNAME` to the container ID, and Next's standalone `server.js` binds to `process.env.HOSTNAME` when set instead of `0.0.0.0`, making it unreachable at `localhost` from inside its own container. `Dockerfile`'s runner stage now explicitly sets `ENV HOSTNAME=0.0.0.0`.
- **Coolify deploy**: Hardened `apk add --no-cache curl` in the `runner` stage against transient Alpine mirror/TLS blips (observed as `TLS: unspecified error` fetching `APKINDEX.tar.gz`, failing the whole build) by retrying up to 3 times with backoff.

### Removed

- **Login/Account**: Removed login and personal-library features entirely — `useSpotifyAuth`/`useGoogleAuth`/`useSpotifyUser`/`useSpotifyLibTracks`, `AuthCallbackHandler`, the `/account`, `/me-spotify-library`, and `/auth/{spotify,google}/callback` pages, and their popups (`AuthPopup`, `SpotifyAuthErrorPopup`, `AuthErrorPopup`, `SpotifyAllowlistPopup`), plus the dead `useGenreDeletion` hook and `GenreDeletionPopup`. `grow-the-music-tree-api` has no user/auth model (single-tenant, static API key) — per-user auth was never going to be built there, and personal-library features belong to `hear-the-music-tree-frontend` (v2.0.0 precedent). `providers.tsx` drops the `SessionProvider` wrap, `AppContent.tsx` drops the auth hook calls, `MenuGroup.tsx` drops the `authRequired`-gated click interception, and `routes.ts`/`site-urls.ts`/`next.config.js` drop the now-dead auth-routing and `NEXT_PUBLIC_BACKEND_BASE_URL`/`NEXT_PUBLIC_HTMT_API_ROOT_SEGMENT` machinery.
- **Vercel**: Removed the remaining `NEXT_PUBLIC_VERCEL_ENV`-gated code in `site-urls.ts` and `grow-api-upstream-url.ts` (dead now that Coolify never sets it) and the `@vercel/analytics` dependency, whose script 404s off Vercel.
- **Dead upload wiring**: Removed the `NEXT_PUBLIC_TRACK_UPLOAD_TIMEOUT_MS` env var end-to-end (`next.config.js`, `scripts/verify-env.mjs`, `Dockerfile`, CI, `docs/DEPLOYMENT.md`, `README.md`, env templates) and the `uploadTimeoutMs` prop passed to `GenreTreeView` in `reference-genre-tree/page.tsx` — app-kit 2.0.0 already dropped the corresponding `uploadTimeoutMs`/`onUploadFiles` wiring from `GenreTreeView`, so this was already a type error against the updated pin, not just dead code. Also removed `src/lib/constants/domain.ts`, whose 5 exported constants had zero call sites.
- **`@behindthemusictree/genre-tree-view`**: Dropped the direct dependency entirely. `@behindthemusictree/app-kit` is the intended sole facade over `genre-tree-view`, and its `4.2.0` release closes the last gap (its stylesheet) that still required consuming `genre-tree-view` directly.

### CI

- **Coverage gate**: `pnpm test` in CI's "Run Tests" job now runs `pnpm test:coverage` (added the missing `@vitest/coverage-v8` dependency) and fails the build if coverage drops below `vitest.config.ts`'s new `coverage.thresholds`. Also fixed the `coverage.exclude` glob (`node_modules/` → `**/node_modules/**`), which wasn't matching nested paths and let a stray, gitignored `out/` build directory of pre-instrumented vendor code inflate line/statement coverage from a true ~21% to a misleading ~85%. Thresholds are set to today's real numbers (lines/statements 21%, functions 51%, branches 71%) as a no-regression floor — raising them is separate, deliberate follow-up work, not bundled here.

## [2.3.0] - 2026-08-18

### Changed

- **Popups**: Replaced local `BasePopup`, `PopupTitle`, and `PopupButtons` (stale forks, never migrated after extraction) with imports from `@behindthemusictree/app-kit/popup`. Each child popup now explicitly passes `topOffset={BANNER_HEIGHT}` to `BasePopup` to preserve the existing banner-reserved positioning, since the shared component defaults `topOffset` to `0`.
- **Deployment**: Moved production/staging hosting from Vercel to Coolify (self-hosted, on the `infrastructure` repo's VPS), matching `hear-the-music-tree-frontend`. Rewrote the `Dockerfile` to a multi-stage build producing a Next.js `output: "standalone"` runtime image, with all `NEXT_PUBLIC_*` vars now passed as Docker build args (Coolify `buildtime_env`) instead of synced to Vercel. `GTMT_API_KEY` moves to a Coolify runtime env var (`static_env`), since it's read server-side at request time rather than baked in at build time.
- **CI**: `.github/workflows/validate.yml` no longer references Vercel; it only runs lint/test/build checks. Deployment is entirely Coolify's responsibility — there is no deploy hook, deploy workflow, or version-tag gate in this repo anymore.

### Added

- **Popups**: Added a full behavioral test suite for the 11 child popups that previously had no test coverage (form submission, button-callback wiring, conditional rendering), following up on the app-kit migration above.

### Documentation

- **README**: Fixed the project structure diagram and example env vars, which had drifted from the actual `src/` layout and `env/development/example` file. Added the `NPM_TOKEN`/GitHub Packages install step, linked docs under `docs/` that weren't referenced (testing, style guide, semantic HTML, auth), and split the feature list into shipped vs. planned (AI genre detection, smart playlists, and community voting aren't implemented yet).
- **AI agent instructions**: Replaced the unused `.cursor/rules/*.mdc` files with a single `AGENTS.md` (symlinked as `CLAUDE.md`) following the cross-tool AGENTS.md standard, and updated `CONTRIBUTING.md`, `docs/STYLE_GUIDE.md`, and `.github/copilot-instructions.md` to reference it instead of the removed Cursor rules.

### Fixed

- **Reference genre tree writes**: Fixed `401 Unauthorized` on genre/genre-playlist create, update, delete, and load-example requests. `grow-the-music-tree-api` requires an `X-API-Key` header on writes, which `@behindthemusictree/app-kit`'s transport layer has no mechanism to attach. Added a server-side proxy (`src/app/api/grow-proxy/reference/[...path]/route.ts`) that holds the key (`GTMT_API_KEY`, server-only) and forwards `reference/**` traffic to grow-api with it attached; `getGrowBackendBaseUrl()` now points at this same-origin proxy instead of the upstream host directly.

### Removed

- **Vercel**: Removed `vercel.json`, `.github/workflows/vercel-deploy.yml`, `.github/workflows/vercel-sync-env.yml`, and `scripts/vercel-sync-env-from-github.sh`. Production/staging no longer deploy from a semver tag or manual dispatch; Coolify auto-deploys on every push to `main`/`develop` instead.

## [2.2.0] - 2026-08-14

### Added

- **Player footer**: Added TheMusicTree brand badge (`TheMusicTreeByline` in a pill) to the persistent player footer, moved there from the app header, which no longer shows it.
- **Reference genre tree**: Wired the reference genre tree page to GrowTheMusicTree's own API (`getGrowBackendBaseUrl()`, resolving `GTMT_API_SUBDOMAIN` + `NEXT_PUBLIC_GTMT_API_ROOT_SEGMENT`) instead of HearTheMusicTree's.

### Changed

- **Audio player**: Redesigned as a compact 56px "now playing" strip instead of a Spotify/Windows-Media-Player-style transport bar. Dropped the album-art image and large circular buttons; the track title/artist is now clickable and opens the tracklist sidebar, transport controls are flat icons, and the seek bar is a thin neutral strip along the top edge instead of a thick blue slider. It also now renders unconditionally as a persistent footer with an idle state, instead of mounting/unmounting (and shifting content height) when playback starts and stops.
- **UI primitives**: Replaced local `Button`, `RingLoader`, and `IconTextButton` (byte-identical forks of `@behindthemusictree/app-kit/ui`, never migrated after extraction) with imports from the package. Removed unused local `Table`, `Input`, `Skeleton`, and `Pagination` copies, which had zero call sites.
- **`@behindthemusictree/brand`**: Bumped to `11.6.0` and imported its `tokens/theme.css` in `layout.tsx`, defining the CSS var color tokens (`--color-neutral-*`, `--color-red-*`, `--color-green-*`, `--color-blue-*`) that `@behindthemusictree/app-kit`'s `ui` components now reference.
- **`@behindthemusictree/app-kit`**: Bumped to `0.2.0`. `ui` components (`Button`, `Pagination`, `RingLoader`, `Skeleton`, `TrackUploadPopup`) now reference brand's CSS var color tokens instead of hardcoded Tailwind color classes — no visual change on its own.

## [2.0.1] - 2026-08-11

### CI

- **GitHub Copilot code review**: Added `.github/copilot-instructions.md` pointing Copilot's PR review at this repo's conventions (`CONTRIBUTING.md`, `docs/STYLE_GUIDE.md`, `.cursor/rules/*.mdc`).
- **PR type labeler**: Fixed `breaking-change` auto-labeling false positive — the detector matched any non-empty text after the `## Breaking Changes` heading, including the PR template's own HTML-comment placeholder and a plain "None." filler, so it labeled nearly every PR as a breaking change. It now strips HTML comments and ignores "None"/"N/A" filler before checking for real content.

### Changed

- **Header nav**: Added an "About" link to the main header nav. The `/about` page previously had no entry point anywhere in the UI.
- **`@behindthemusictree/app-kit`**: Bumped to `0.1.11`. `GenreTreeSkeleton` now renders a horizontal SVG tree (rounded cards, curved connectors, root accent dot, shimmer sweep) that visually approximates the real `GenreTreeView` layout, replacing the previous dark, vertically-indented avatar+bar list skeleton. `GenreTreeView`'s "Add root" button is now hidden while the tree is loading, instead of staying visible and clickable throughout. (`0.1.10` only added a GitHub Copilot code-review skill to the app-kit repo — no functional change.)

### Fixed

- **Spotify library tracks**: Guarded `useListSpotifyLibTracks` against `fetchWrapper` resolving to `null` (auth not ready yet, or a handled connectivity/backend error), throwing a clear error instead of feeding `null` into `parseWithLog`'s root schema, which previously logged a confusing `{ fieldErrors: {}, formErrors: ['Expected object, received null'] }` Zod-flatten dump.
- **`@behindthemusictree/app-kit`**: Bumped to `0.1.7`, which closes the same class of bug at its source — `parseWithLog` now throws a clear `"received null response before schema validation"` error for any `null`/`undefined` response instead of running it through `schema.safeParse`, covering every other app-kit consumer (`useFetchGenre`, `useQueryWithParse`, etc.) that previously had no guard.
- **`@behindthemusictree/app-kit`**: Bumped to `0.1.8`. This release only fixes a CORS issue in app-kit's own `apps/playground` (unused here); no behavior change for this app.

## [2.0.0] - 2026-08-09

### Changed

- **Shared plumbing**: Replaced local genre-tree/player/track-list/upload/popup/auth/transport infrastructure with the published `@behindthemusictree/app-kit` package, now shared with `hear-the-music-tree-frontend`. `reference-genre-tree` renders `GenreTreeView` from the package instead of a local component; hooks that need the backend base URL now take it as an explicit `getBackendBaseUrl` parameter.
- **`@behindthemusictree/genre-tree-view`**: Bumped to `0.3.0`.
- **`@behindthemusictree/app-kit`**: Bumped to `0.1.6` (initially `0.1.2`, which depends on `genre-tree-view@0.3.0` natively, removing the need for the `pnpm.overrides` entry that previously forced it; see Fixed below for the subsequent `0.1.3`-`0.1.6` bumps).

### Fixed

- **Toolbar hover flicker**: Bumped `@behindthemusictree/app-kit` to `0.1.4`, which memoizes the `PopupProvider`, `TrackListProvider`, `TrackListSidebarVisibilityProvider`, and `SessionProvider` context values and their handlers (`showPopup`/`hidePopup`, `toTrackAtPosition`/`playNewTrackListFromUploadedTrackUuid`/`playNewTrackListFromGenrePlaylist`, `toggleTrackListSidebar`/`showTrackListSidebar`/`hideTrackListSidebar`, `setSession`/`clearSession`). They were previously recreated on every render, breaking memoization for consumers. `SessionProvider`'s `clearSession` in particular cascaded through `useFetchWrapper`'s `fetch` — a dependency of nearly every data-fetching hook in the package — into downstream effects (e.g. the genre tree's tree-rebuilding effect), causing them to rerun on unrelated re-renders and produce a toolbar show/hide flicker on hover even after the `0.1.2`/`0.1.3` fixes.
- **Toolbar hover flicker (recurrence)**: Bumped `@behindthemusictree/app-kit` to `0.1.6`, fixing a genuine circular dependency in `PlayerProvider` between `onTrackEnd` state and `loadTrackForPlayer` — unlike the `0.1.2`-`0.1.4` fixes above, this wasn't an unmemoized-context-value bug but two otherwise-correct dependency arrays forming an actual cycle (`loadTrackForPlayer` depended on `onTrackEnd`, and `AutoAdvance`'s effect called `setOnTrackEnd` with a fresh closure every time `handleNextTrack`, derived from `loadTrackForPlayer`, changed identity), producing an unconditional infinite render loop from page load. Fixed upstream by reading `onTrackEnd` via a ref inside the `ended` event listener instead of listing it as a `loadTrackForPlayer` dependency.

### Removed

- **MyMusicTree / My Genre Playlists / My Library**: Removed `/me-genre-tree`, `/me-genre-playlists`, and `/me-uploaded-library`. These personal-library features have moved to `hear-the-music-tree-frontend`, their proper home.
- **Reference genre tree**: Removed the redundant "TheMusicTree" page title above `GenreTreeView`. `Page` now supports a `visuallyHiddenTitle` option so the page still exposes a real, distinct `<h1>` ("Reference Genre Tree") for accessibility without reserving visible header space.

## [1.6.0] - 2026-08-01

### Changed

- **Genre tree component**: Extracted the D3-based genre tree visualization into a standalone, reusable package, `@behindthemusictree/genre-tree-view`, so it can be shared across BehindTheMusicTree repos. `me-genre-tree`/`reference-genre-tree` now render it through a thin adapter that maps app data to the package's generic node shape and wires its callback props to existing hooks/contexts; the previous in-repo `tree-renderer.ts`, `NodeHelper.tsx`, and `d3-helper/*` were removed.

### Fixed

- **Org assets dependency**: Switched from the stale `@behindthemusictree/assets` package to `@behindthemusictree/brand`, which is the package actually published from the org's asset source repo. Mark asset subpaths moved from `/brand/*` to `/marks/*` to match the new package's exports map.
- **Brand package**: Bumped `@behindthemusictree/brand` to `11.5.2`, which fixes broken image URLs in `TheMusicTreeByline`/`TheMusicTreeMarkLink` (previously bundled as relative paths that only resolved correctly relative to the package's own module location, 404ing in this app).

## [1.5.1] - 2026-06-20

### CI

- **Validate workflow**: Now also runs on `push` to `develop` and `main` (previously pull-request only), so merges and direct pushes are validated. Fixed `NPM_TOKEN` to read the `GH_PACKAGES_TOKEN_READ` secret (was referencing a stale secret name, causing `npm ci` to fail).

### Fixed

- **Next.js**: Bumped **next** and **eslint-config-next** to **16.2.3** to remediate **GHSA-q4gf-8mx6-v5v3** (denial of service via Server Components).

- **Vite (Vitest)**: Added `overrides.vite` **~7.3.2** so the lockfile resolves **7.3.2**, remediating **CVE-2026-39363** (arbitrary file read via the Vite dev server WebSocket when the dev server is reachable on the network).

- **Site URLs**: `getBackendBaseUrl()` and `getAudiometaUrl()` now throw if `HTMT_API_SUBDOMAIN` / `AUDIOMETA_FRONT_SUBDOMAIN` are missing, instead of silently building a malformed URL.

- **Site URLs**: `getBackendBaseUrl()` no longer honors a stale `NEXT_PUBLIC_BACKEND_BASE_URL` left in a Vercel project's environment settings — the override now only applies outside Vercel (when `NEXT_PUBLIC_VERCEL_ENV` is unset), e.g. for local or remote dev.

## [1.5.0] - 2026-04-05

### Added

- **Organization social links**: Sidebar footer row uses **`GithubSocialLink`**, **`LinkedInSocialLink`**, **`MastodonSocialLink`**, and **`EmailSocialLink`** from **`@behindthemusictree/assets`** (with **`icon-links.css`**).

### Changed

- **`@behindthemusictree/assets`**: Bumped to **6.1.0**. Banner **`TheMusicTreeByline`** follows v6 (organization site **`href`** baked into the published package; no app env). **`imageStyle`** height aligned with the org marketing site header.

### Removed

- **`NEXT_PUBLIC_THEMUSICTREE_URL`**: Dropped from required env (no longer used for the lockup).

### Documentation

- **README**: Added ecosystem section with portfolio links (`themusictree.org`, GrowTheMusicTree project page, `the-music-tree-frontend`).
- **Vercel / GitHub Packages**: Document that **`NPM_TOKEN`** must be set for **Preview** as well as Production; add troubleshooting for failed **`npm install`** ([`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)). **CONTRIBUTING** install steps note **`NPM_TOKEN`** for local **`npm install`**. Add **`E401` / “token provided”** troubleshooting (SSO, fine-grained PAT, no **`GITHUB_TOKEN`** on Vercel). Add **`E403`** / **`read_package`** (CI and **`GH_PACKAGES_TOKEN`**) troubleshooting.

### Fixed

- **Dependencies**: Update `happy-dom` from `20.0.11` to `20.8.9` to remediate high-severity CVE-2026-33943 (unsanitized export names in `ECMAScriptModuleCompiler`).

### CI

- **Vercel sync env**: Treat **`GH_PACKAGES_TOKEN`** / **`NPM_TOKEN`** like other inputs—validate in the workflow and require **`NPM_TOKEN`** for **`full`** sync in **`scripts/vercel-sync-env-from-github.sh`** (fail if missing).
- **Validate**: Use **`secrets.GH_PACKAGES_TOKEN`** as **`NPM_TOKEN`** for **`npm ci`** (not **`github.token`**), with an up-front job that fails clearly if the secret is missing; fixes **403** `read_package` when **`@behindthemusictree/*`** is published from another org repository.

## [1.4.6] - 2026-03-28

### Documentation

- **Cursor / Git Flow**: Add **“Never bypass PRs to `main` or `develop`”** to [`.cursor/rules/git-flow-branches.mdc`](.cursor/rules/git-flow-branches.mdc) so automation matches **CONTRIBUTING.md** (no local `git merge` + `git push` to **`main`** / **`develop`**; use GitHub PRs, then pull locally before tagging).

## [1.4.5] - 2026-03-28

### Documentation

- **Releases**: State that **`npm version`** and shipping **`vX.Y.Z`** run on **`main` only**, after merging **`release/*` or `hotfix/*`** via PR; align [CONTRIBUTING.md](CONTRIBUTING.md) §7, [docs/VERSIONING.md](docs/VERSIONING.md), changelog contributor note, and Cursor rules (`.cursor/rules/versioning.mdc`, `git-flow-branches.mdc`, `semver-guide.mdc`).

### CI

- **Production deploy**: [`vercel-deploy.yml`](.github/workflows/vercel-deploy.yml) runs on push of semver tag **`vMAJOR.MINOR.PATCH`** (guarded so pre-release-style tags do not trigger) or on **`workflow_dispatch`**, not on every push to `main`. [`scripts/vercel-sync-env-from-github.sh`](scripts/vercel-sync-env-from-github.sh) requires the tag version to match **`package.json` `version`** on tag pushes; manual dispatch uses `package.json` only. Preview stays `<version>-dev+<sha>`.

## [1.4.4] - 2026-03-28

### CI

- **Vercel**: Add `vercel-sync-env.yml` for manual full sync of mapped `NEXT_PUBLIC_*` variables to Vercel production and/or preview (no deploy hooks). Slim `vercel-deploy.yml` to **`main` only**: production `NEXT_PUBLIC_APP_VERSION` + production deploy hook; remove `develop` trigger and staging job. Staging builds use Vercel Git on `develop`. Add `scripts/vercel-sync-env-from-github.sh`.

### Documentation

- **Git Flow and tooling**: Align CONTRIBUTING, PR template, branch-protection error copy, `docs/STYLE_GUIDE.md`, and `.cursor/rules` (`git-flow-branches.mdc`, `pr-description-workflow.mdc`) with enforced PR branch prefixes; document `chore/*` for CI changes (not `ci/*`). Update DEPLOYMENT, VERSIONING, README, CONTRIBUTING, and `validate.yml` comment for the two-workflow model.

## [1.4.3] - 2026-03-28

### CI

- **Vercel deploy**: Replace `publish.yml` and `sync-vercel-env.yml` with `vercel-deploy.yml`, which syncs `NEXT_PUBLIC_*` variables to Vercel, sets `NEXT_PUBLIC_APP_VERSION` from `package.json` and the short Git SHA (`<version>-dev+<sha>`), and triggers deployment via the `VERCEL_DEPLOY_HOOK` secret on GitHub environments `PROD` and `STAGING`. Removes the previous publish workflow.
- **Vercel Git**: Add `vercel.json` with `git.deploymentEnabled.main: false` so pushes to `main` do not trigger a production deployment from Git; production deploys still run via the CI deploy hook. Preview and other branches (e.g. `develop`) keep automatic Git deployments.
- **Branch protection**: Allow `fix/*` as a valid source branch for pull requests targeting `develop`.

### Fixed

- **Dependencies**: Pin `picomatch@2` and `picomatch@4` via npm overrides (CVE-2026-27904).

### Documentation

- **Deployment and versioning**: Update `docs/DEPLOYMENT.md`, `docs/VERSIONING.md`, `README.md`, and `CONTRIBUTING.md` for hook-based Vercel deploys, required env configuration, and release flow (PR-only merges to `main`, release tag on `main`).
- **Contributor workflow**: Update `.cursor/rules/pr-description-workflow.mdc` so draft PR descriptions live under `.pr-descriptions/<branch-name>.md`.

## [1.4.2] - 2026-03-26

### CI

- **Sync Vercel env**: `NEXT_PUBLIC_BACKEND_BASE_URL` includes the API root from required repo var `HTMT_API_ROOT_SEGMENT` (e.g. `v2`); the workflow fails validation if it is missing. Preview/staging API host uses `staging.<HTMT_API_SUBDOMAIN>.<DOMAIN_NAME>` instead of `<subdomain>-test.<DOMAIN_NAME>`. Preview job prefers `SPOTIFY_CLIENT_ID_STAGING` / `GOOGLE_CLIENT_ID_STAGING`, with fallback to the existing `*_TEST` variables. Subdomain GitHub variables are `HTMT_API_SUBDOMAIN`, `GTMT_FRONT_SUBDOMAIN`, and `AUDIOMETA_SUBDOMAIN` (replaces the previous `*_SUBDOMAIN_NAME` names).

## [1.4.1] - 2026-03-15

### CI

- **Validate workflow**: Trigger only on `pull_request` to `develop` and `main`; removed `push` trigger so validation runs on PRs instead of every push.

### Removed

- **Metadata Manager page and related code**: Removed `/metadata-manager` page, `useGetFullMetadata` hook (`useAudioMetadata.ts`), `AudioMetadataDetailed` schema, and `audio-metadata` API domain. This functionality has been moved to the audiometa-frontend repository.

## [1.4.0] - 2025-03-12

### Improved

- **Metadata Manager**: Reorganized and expanded metadata display into six sections (Technical information, Unified metadata, By metadata format, Format priorities, Formats headers, Metadata raw) with responsive grid layout (1 col → 2 on md → 3 on lg). Uses `AudioMetadataDetailed` and Zod validation via `AudioMetadataDetailedSchema` and `AlbumDetailedSchema`; `useGetFullMetadata` integrated with validated response. Includes updated unit tests for metadata display and "No metadata" placeholder.

### Changed

- **Popups**: Refactored all popup components to function components. `BasePopup` is now a function component instead of a class; all 14 child popups (TrackUploadPopup, FormPopup, AuthPopup, ImagePopup, GenreCreationPopup, InternalErrorPopup, AuthErrorPopup, GenreRenamePopup, NetworkErrorPopup, SpotifyAuthErrorPopup, GenreDeletionPopup, InvalidInputPopup, SpotifyAllowlistPopup, UploadedTrackEditionPopup) compose it via `<BasePopup {...props} />` with `useState`/`useCallback` where they had local state or handlers. No change to public props or behavior.

- **Page component**: Use semantic HTML per `docs/SEMANTIC_HTML.md`: outer wrapper is `<div>` (layout already has one `<main>` in AppContent; avoid nested main). Title block is `<header>` with `<h1>`, content in a sibling div. Required `dataPage` prop sets `data-page` on the wrapper for E2E/analytics; all page routes pass `dataPage`.

### Documentation

- **Versioning**: Documented `npm version` as the standard way to bump versions in `docs/VERSIONING.md` (patch/minor/major and exact version with `--no-git-tag-version`). Aligns with CONTRIBUTING and avoids extra tooling.

## [1.3.0] - 2025-03-08

### Added

- **Full track metadata and Metadata Manager**: Fetch and display full audio metadata for a chosen file. New Metadata Manager page at `/metadata-manager` with file picker and full metadata JSON display; `useGetFullMetadata` hook and `audio-metadata/full` API endpoint. Artist display formatting via `getArtistsDisplay` on the uploaded library page. Track upload popup now passes file and genre correctly to `onProcessFile` and uses configurable timeout (`NEXT_PUBLIC_TRACK_UPLOAD_TIMEOUT_MS`). Includes unit tests for Metadata Manager and TrackUploadPopup.

- **Health endpoint**: `GET /health` returns `200` with JSON `{ "status": "ok" }` for uptime checks, load balancers, or readiness probes. Includes unit tests.

### Changed

- **Development environment layout**: Renamed `env/dev/` to `env/development/`. Templates live in `env/development/example/` (e.g. `.env.development.example`, `.env.development.api-local.example`, `.env.development.api-remote.example`). Presets go in `env/development/available/` (gitignored). Run `./scripts/setup-env-dev.sh local` or `remote` to copy a preset to `.env.development.local`. PORT is read from that file; the separate `.env.port` file is no longer used. README and CONTRIBUTING updated with new paths and instructions.

## [1.2.3] - 2025-02-23

### Added

- **Track upload timeout**: Timeout for track upload requests is configurable via required env var `NEXT_PUBLIC_TRACK_UPLOAD_TIMEOUT_MS` (no fallback). Deploy workflow sets it from GitHub variable `TRACK_UPLOAD_TIMEOUT_MS`. Default recommendation 300000 ms (5 min) for large files (e.g. 80 MB).

- **Spotify allowlist tests**: Unit tests for SpotifyAllowlistPopup (title, message, Back button, mailto link) and for the Spotify OAuth callback page when the backend returns user-not-in-allowlist. Vitest `resolve.alias` added so `.jsx` files resolve path aliases in tests.

## [1.2.2] - 2025-02-21

### Fixed

- **OAuth code invalid or expired**: When the backend returns that the authorization code was already used, expired, or invalid (Google or Spotify), the app now shows the auth popup again and redirects to `/`. Stored redirect URL for that provider is cleared so the next successful sign-in does not use a stale redirect.

### Added

- **Spotify invalid client (500)**: Backend 500 responses with `details.code === "spotify_invalid_client"` are mapped to `BACKEND_SPOTIFY_OAUTH_INVALID_CLIENT` (BAC4018). The Spotify callback and AuthCallbackHandler show the internal-error popup with that code and redirect to `/`.

### Changed

- **Allowlist popup**: The “Your Spotify account is not yet authorized for this app” popup (and the Spotify authentication error popup) now dismiss automatically when the user navigates to a page that does not require Spotify auth (e.g. About, Reference Genre Tree). The connectivity error is cleared so the popup does not reappear until a Spotify-required action triggers it again.

## [1.2.1] - 2025-02-20

### CI

- **Deployment workflow**: Generate nginx environment fragment (port) as artifact for reuse by reusable workflows
- **Deployment workflow**: Use `APP_PORT` consistently; remove `GTMT_FRONT_PORT`. Nginx fragment filename is now `APP_PORT.env`
- **Deployment workflow**: Include `APP_PORT` in required vars/secrets checks and standardize env var validation output
- **Publish workflow**: Add Spotify Client ID for test environment in deployment inputs

## [1.2.0] - 2025-02-20

### Added

- **Google sign-in**: Google OAuth 2.0 flow alongside Spotify. Auth popup and account page offer "Sign in with Google". Requires `NEXT_PUBLIC_GOOGLE_CLIENT_ID` and `NEXT_PUBLIC_GOOGLE_REDIRECT_URI`. Backend must expose `POST auth/google/` accepting `{ code }` and returning `{ accessToken, refreshToken, expiresAt }`.

## [1.1.0] - 2025-02-15

### Added

- **Parse and log for API responses**: `parseWithLog()` helper and `useQueryWithParse` hook so endpoint hooks validate responses with Zod and log schema errors with context
- **Spotify profile URL**: `spotifyUserProfileUrl(spotifyUserId)` in routes constants for account page "Open in Spotify" link
- **Session restore gate**: `sessionRestored` flag in SessionContext so auth-dependent queries wait for localStorage session before running (avoids reconnect on refresh)

### Changed

- **Menu and auth popup**: Clicking a menu item with `authRequired: false` closes the auth popup; clicking with `authRequired: true` when not authenticated shows the auth popup and prevents navigation
- **Account page**: Profile card only when `profile.id` is set; otherwise show "Connect Spotify". Removed Country and Subscription from Profile Details (not in API). Error messages only in popups, not on page
- **Spotify user schema**: Support paginated camelCase API response (`results[0]`) via `SpotifyUserFromApiResponseSchema`; removed `country` and `product` from type and UI (not in response)
- **Invalid input errors**: Use InternalErrorPopup with dedicated code and `console.error` of error details instead of a separate InvalidInputErrorPopup

### Fixed

- **Player**: Disabled **Next** button when no next track in track list
- **Account**: Fixed Spotify endpoint path to use 'users' instead of 'user'
- **Spotify**: Streamlined account page by integrating useSpotifyUser hook and improving loading/error handling
- **Session on refresh**: Spotify user query runs only after session is restored from localStorage so users no longer need to reconnect on every page refresh

### Documentation

- **Semantic Versioning guide**: Added `docs/SEMVER_GUIDE.md` defining when to bump MAJOR, MINOR, or PATCH for this Next.js app; referenced from CHANGELOG and `docs/VERSIONING.md`; added Cursor rule `semver-guide.mdc` and updated `versioning.mdc` to use the guide

## [1.0.0] - 2025-02-12

### Added

- **global-error.tsx**: Added minimal global error boundary for static export so `/_global-error` prerenders without context (fixes "useContext of null" build failure)

- **Reference Genre Tree Page**: Added public `/reference-genre-tree` page for community-shared taxonomy
  - No authentication required - accessible to all users
  - Displays evolving genre tree contributed by the entire community
  - Read-only interface (no genre creation for public access)
  - Uses public API endpoints: `reference-genre-playlists/` and `reference/genres/tree/load/`
  - Includes comprehensive documentation and page-level docs

### Changed

- **Static export and layout**: Route group `(app)` so app shell (Providers, AppContent) only wraps main routes; root layout is minimal (html, body). Ensures `/_not-found` prerenders without client hooks (fixes "useEffect of null" on not-found). Removed duplicate PopupProvider from root layout. Added explicit viewport export and productionBrowserSourceMaps in next.config; turbopack.root set to absolute path.

- **API Endpoint Centralization**: Centralized all API endpoint definitions into domain-specific contract files
  - Created `src/api/endpoints/genres.contract.ts`, `playlists.contract.ts`, `library.contract.ts`, and `user.contract.ts`
  - Replaced hardcoded endpoint strings with centralized functions across all hooks
  - Co-located query key constants with endpoint definitions for better maintainability

- **Build Configuration**:
  - Renamed `src/proxy.ts` to `src/middleware.ts` for proper Next.js middleware handling

- **Genre Hooks Enhancement**: Added `scope === "reference"` parameter to all genre-related hooks for distinguishing regular and reference resources
  - Updated `useListGenres`, `useFetchGenre`, `useCreateGenre`, `useUpdateGenre`, `useDeleteGenre` with reference support
  - Modified endpoint functions to conditionally return reference or regular API paths

- **Endpoint Structure Refinement**: Restructured endpoint objects to use nested sub-objects instead of parameterized functions
  - Updated genre endpoints to use `genreEndpoints.me.*` and `genreEndpoints.reference.*` for better type safety
  - Updated playlist endpoints to use `playlistEndpoints.my.*`, `playlistEndpoints.full.*`, and `playlistEndpoints.reference.*`
  - Updated query keys to use `genreQueryKeys.me.*` and `genreQueryKeys.reference.*` instead of 'my' and 'myGenres'
  - Fixed all fetch wrapper calls to use correct parameter signatures across `useGenre.ts`, `useGenrePlaylist.tsx`, `useSpotifyAuth.ts`, and `useSpotifyLibTracks.ts`
  - Added complete CRUD operations to playlist and library contracts for consistency with genre contracts
  - Added missing query keys (list, detail) to playlist and library contracts to match genre contract structure
  - Restructured library contract to use factory function pattern with `me` and `reference` sections for consistency

### CI

- **Publish workflow**: Added `build` job that runs `npm ci` and `npm run build` before Docker build-and-push so app build failures are caught in CI

## [0.2.0] - 2025-02-06

### Changed

- **Next.js Upgrade**: Upgraded Next.js from 15.5.7 to 16.1.6
  - Updated eslint-config-next to 16.1.6 to match Next.js version
  - Next.js 16 includes Turbopack as default stable bundler, React Compiler support, and improved caching APIs
  - React 19.2 support and enhanced routing capabilities

- **Dependency Management**: Updated dependencies and improved version pinning
  - Removed caret (^) prefixes from all dependencies for consistent builds
  - Updated multiple dependencies: @fortawesome/react-fontawesome (0.2.0 → 3.1.1), @sentry/nextjs (9.12.0 → 10.38.0), eslint (8.57.0 → 9.39.2), jsdom (26.0.0 → 28.0.0)
  - Added package.json overrides section for glob dependency (13.0.1)
  - Added TypeScript 5.8.3 to devDependencies

- **Environment Templates**: Environment templates in `env/development/example/`, presets in `env/development/available/`
  - Updated CONTRIBUTING.md and README.md references to new location
  - Removed deprecated template files (.env.config-generation-tester, .env.dev.template)

- **Project Rename**: Renamed project from "Bodzify Ultimate Music Guide" to "GrowTheMusicTree"
  - Updated package.json and package-lock.json with new project name
  - Updated application title and meta description in layout.tsx
  - Updated all documentation files (README.md, VISION.md, TODO.md, CONTRIBUTING.md)
  - Updated GitHub templates and discussion templates with new project name
  - Updated repository URLs from Bodzify organization to BehindTheMusicTree organization
  - Updated LICENSE copyright to BehindTheMusicTree
  - Updated CI/CD workflows with new organization references

- **Build System**: Switched from server-side rendering to static export for improved deployment
  - Added `output: 'export'` to next.config.js to enable static site generation
  - Modified entrypoint.sh to copy static build output from `out/` to `build/` directory
  - Disabled image optimization with `images: { unoptimized: true }` for compatibility with static export
  - Removed middleware (src/middleware.ts) as it's incompatible with static export
  - Added root page (src/app/page.tsx) with redirect to `/my-genre-tree`
  - Enables serving via static file server (Nginx) instead of Node.js runtime
  - Reduces container resource requirements and improves deployment flexibility

### Documentation

- **Project Documentation Setup**: Comprehensive documentation structure for open-source project
  - Added CONTRIBUTING.md with Git Flow workflow, development guidelines, and PR process
  - Added VISION.md with project mission, values, roadmap, and target audience
  - Added TODO.md for tracking future work organized by priority and category
  - Added CODE_OF_CONDUCT.md based on Contributor Covenant 2.1
  - Simplified README.md with clear structure: features, tech stack, quick start
  - Added changelog best practices guide with examples for React/Next.js frontend

- **GitHub Templates**: Added comprehensive issue and PR templates
  - Bug report template with browser, OS, and device information fields
  - Feature request template with component/area and priority selection
  - Pull request template with detailed checklist for code quality, testing, and documentation
  - Issue template config to guide users to appropriate resources

- **GitHub Discussions**: Added discussion welcome template
  - Defined discussion categories (Ideas, Q&A, Music & Genres, Show and Tell, Announcements, Development)
  - Community guidelines and best practices
  - Instructions for effective participation

- **License**: Added Apache License 2.0 with references across documentation

- **GitHub Labels**: Added comprehensive labeling system for issues and PRs
  - Created LABELS.md documentation with full label catalog and usage guidelines
  - Added executable script to create all labels via GitHub CLI
  - Defined 9 label categories: type, priority, component, technology, status, size, special, platform
  - Added automatic PR labeling workflow based on file changes
  - Updated CONTRIBUTING.md with labels section

- **Versioning Documentation**: Added comprehensive versioning strategy documentation
  - Created `docs/VERSIONING.md` with complete versioning strategy and tag naming conventions
  - Documents semantic versioning format, pre-release versions (dev, rc, beta, alpha), and version extraction logic
  - Includes usage examples for creating releases, development tags, and pre-release tags
  - Documents cleanup process for pre-release tags

- **Development Workflow**: Enhanced CONTRIBUTING.md with testing builds during development
  - Added section on testing builds from feature/hotfix branches using development tags
  - Guidelines for choosing version numbers for dev tags
  - Instructions for republishing development tags after changes
  - Added cleanup steps for pre-release tags in release process
  - Reorganized branch protection section for better clarity
  - Updated installation instructions to use `npm install --legacy-peer-deps` flag
  - Documented peer dependency conflict handling, particularly with ESLint 9 and its plugins

- **Installation Instructions**: Updated README.md and CONTRIBUTING.md with legacy peer deps flag
  - Added `--legacy-peer-deps` flag to npm install commands for consistent dependency resolution
  - Documented reason: handles peer dependency conflicts, especially with ESLint 9 and plugins
  - Ensures consistency between local development and Docker builds

### CI

- **PR Description Workflow**: Added cursor rule for PR description management
  - PR descriptions must be drafted in `.pr-descriptions/` directory (git-ignored)
  - Ensures use of PR template and iterative refinement before publishing
  - Added `.pr-descriptions/` to .gitignore

- **Versioning Strategy**: Refactored CI/CD workflows to extract version from git tags
  - Replaced `deploy.yml` with `publish.yml` workflow
  - Version is now extracted dynamically from git tags instead of GitHub variables
  - Supports semantic versioning with `v` prefix (e.g., `v0.2.0`)
  - Supports pre-release versions: development tags (`-dev`), release candidates (`-rc`, `-beta`, `-alpha`)
  - Version extraction logic: extracts from tag ref when triggered by tag push, falls back to latest tag otherwise
  - Removed dependency on `APP_VERSION` GitHub variable
  - Version is passed between jobs via workflow outputs

- **Auto-labeler Workflows**: Added comprehensive automated labeling system
  - **File-based PR labeler**: Applies component/technology labels based on changed files
  - **PR size labeler**: Automatically calculates and labels PR size (xs/s/m/l/xl) with line counts
  - **PR type labeler**: Detects PR type from title/description (feat, fix, docs, etc.) and breaking changes
    - Improved breaking change detection to avoid false positives from template text
    - Detects breaking changes via '!' in title, checked checkbox, "BREAKING CHANGE:" note, or content in Breaking Changes section
    - Improved dependency detection to avoid false positives from template checklist text
    - Only labels as dependencies when title/description explicitly mentions dependency updates, package.json changes, or dependabot
  - **Issue labeler**: Auto-labels issues by type, component, browser, platform, priority, and keywords
  - Reduces manual labeling overhead and ensures consistent label application

- **Branch Protection**: Added Git Flow branch protection workflow
  - Enforces branch naming conventions for PRs to `main` (hotfix/_, release/_ only)
  - Enforces branch naming conventions for PRs to `develop` (feature/_, fix/_, chore/\_, dependabot/\_ only)
  - Automatically comments on invalid PRs with clear instructions
  - Prevents merging branches that don't follow Git Flow workflow

- **Testing Infrastructure**: Added comprehensive testing setup with Vitest
  - Configured Vitest 3.2.4 with React Testing Library for component testing
  - Added test scripts: test, test:watch, test:ui, test:coverage
  - Created 31 passing tests for utilities and UI components
  - Uses happy-dom for faster test execution (2-4x faster than jsdom)
  - Includes @vitest/ui for interactive test debugging

- **CI/CD Refactoring**: Split monolithic CI workflow following Git Flow best practices
  - Created separate workflows: ci.yml (validation), deploy-test.yml, deploy-prod.yml
  - Added reusable deployment workflow (deploy-reusable.yml) to eliminate code duplication
  - Renamed `dev` branch to `develop` following standard Git Flow naming
  - Deploy runs on push to develop and workflow_dispatch

- **Workflows – Vars and secrets check**: First step in each workflow verifies required vars and secrets
  - Validate: no vars/secrets required (step passes)
  - Deploy: checks 15 vars and 3 secrets; fails with list of unset names if any missing

- **Deployment – Spotify Integration**: Added Spotify environment variables to deployment workflow
  - Added NEXT_PUBLIC_SPOTIFY_AUTH_URL, NEXT_PUBLIC_SPOTIFY_CLIENT_ID, NEXT_PUBLIC_SPOTIFY_REDIRECT_URI, and NEXT_PUBLIC_SPOTIFY_SCOPES to server environment configuration
  - Added SPOTIFY_CLIENT_ID to required vars validation

- **Docker Environment Variables**: Simplified environment variable handling in Docker containers
  - Updated entrypoint script to require NEXT*PUBLIC* variables directly instead of non-prefixed versions
  - Removed unnecessary conversion step from non-prefixed to NEXT*PUBLIC* variables
  - Removed unused MUSIC_TREE_API_USERNAME, MUSIC_TREE_API_USER_PASSWORD, SENTRY_AUTH_TOKEN requirements
  - Updated workflows to set NEXT*PUBLIC* variables directly in environment files
  - Fixed "CONTACT_EMAIL must be set" error in dockerized environment

- **CI Configuration**: Fixed Spotify client ID configuration in workflows
  - Corrected SPOTIFY_CLIENT_ID to use GitHub secret instead of variable in publish.yml workflow

- **Node.js Version Management**: Added .nvmrc to specify Node.js 20 LTS requirement
  - Documents required Node.js version for team consistency
  - Prevents build issues with experimental Node versions (Node 23 SIGBUS errors)
  - Matches GitHub Actions CI Node version (20)
  - Enables automatic version switching with nvm

- **Cursor Rules**: Added versioning rule for AI assistance
  - Created `.cursor/rules/versioning.mdc` to guide AI on versioning and tagging conventions
  - Ensures workflows extract version from git tags, not from variables
  - Documents tag naming guidelines for development, pre-release, and release tags
  - Provides version extraction pattern for GitHub Actions workflows

- **CI/CD Server Adaptation**: Updated deployment workflows for new server configuration
  - Updated publish.yml workflow with new secret name for Spotify client ID
  - Added deploy.yml workflow for single environment deployment
  - Adapted workflows to work with new server infrastructure

### Fixed

- **TypeScript Errors**: Resolved multiple type-related build blockers
  - Fixed GenreDeletionPopup type mismatch by adding uuid to Genre interface
  - Completed all error code mappings in app-error-messages.ts (10 errors resolved)
  - Excluded vitest.config.ts from tsconfig to fix moduleResolution conflicts
  - Wrapped useSearchParams in Suspense boundary for Next.js compatibility

- **Build Issues**: Fixed local build failures and image optimization
  - Added sharp ^0.34.5 with Node 20 compatible binaries for Next.js image optimization
  - Regenerated package-lock.json with Node 20 compatible dependencies
  - Updated next-env.d.ts with Next.js 15.5.6 auto-generated routes reference

## [v0.1.2] - 2025-03-26

### Changed

- Upgraded to API version 0.1.2
- Refactored API service into services for better code organization

## [v0.1.1] - 2024-09-29

This release includes enhancements to the tree design and several important bug fixes.

### Enhanced

- Improved tree design for better visualization and usability.

### Fixed

- Resolved issues with the player functionality.
- Prevented genre updates on Genreless.
- Fixed the issue where Genreless was hidden when the player was visible.
- Corrected the track duration display to avoid NaN values.
- Improved handling of long tracklist names to ensure proper display.

## [v0.1.0] - 2024-09-23

### Added

- Initial release
