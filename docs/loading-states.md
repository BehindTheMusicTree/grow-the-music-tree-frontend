# Loading states for remote lists, search and actions

Four states apply to every remote list and search. Use the same meaning everywhere.

| State                 | Meaning                                                                                                    | Presentation                                                                      |
| --------------------- | ---------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------- |
| First load            | Nothing valid for the current scope yet                                                                    | Local skeleton (`Skeleton` with `aria-busy="true"`), same geometry as the content |
| Updating              | Same scope, previous results still valid (`isPlaceholderData`, or a search past its debounce with results) | Keep the rows usable; `aria-busy` and a dimmed list on the list container only    |
| Scope change          | Filter, tree or playback country changed                                                                   | Drop previous results; never show them as current                                 |
| Settled empty / error | The active request finished                                                                                | Empty copy only once settled; an error offers Retry                               |

## Guards

- `usePlaybackQuery` (`packages/grow-core/src/transport/lib/use-playback-query.ts`): a function `placeholderData` only receives data loaded under the current playback key, so results from another country never show as placeholders.
- `useRemoteSearch` (`packages/grow-core/src/genre-tree/useRemoteSearch.ts`): `scope` lists everything other than the query text that changes the results (filters, tree, playback key). `gateFailed` reports a closed gate that cannot open as an error rather than a wait.
- Callers pass their full scope: `useSongSearch` (playback key, genre, playable, limit), `useGenreRemoteSearch` (tree, limit).

## Presentation rules

- No global loader and no new query state; each region owns its feedback.
- A failed page or sort request replaces the rows only: sort and pagination controls stay usable next to the error. A failed first load has no page count, so it shows no pagination.
- No indicator for silent background refetches of the same key.
- Keep the request's own values in controls (sort, page) so rapid actions accumulate.
- Number rows from the response's page, not the requested page.

## Pending actions

- The acting control shows `pending` (ui `Button`: spinner, `aria-busy`, a repeat click is ignored) and stays focusable. Other controls in the same region stay usable.
- Blocking overlay only for tree-restructuring writes (`useUpdateGenre`, `useUpdateGenreParent`, `useSetGenreRoot`, `useExcludeGenre`, `useDeleteGenre`) and for full-list or full-text writes (`useEssentialSongs`, `useUpdateGenreSummary`), which must not race a second submit. Any other curation write opts out with `blocking: false` in its `useCurationMutation` config, or `meta: { blocking: false }` on a direct `useValidatedMutation`.
- Guard keyboard paths with `isPending` (a shortcut can fire while a button is pending).
- Move, Unlink and genre creation popups hide Cancel, the title close button and Escape/backdrop dismissal while their write is pending, so their `onSuccess` (`onDone`, `onClose`) always runs. Other popups keep Cancel enabled; closing during their write is safe, and the mutation's toast reports the result.
