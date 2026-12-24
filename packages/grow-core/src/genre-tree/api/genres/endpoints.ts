import type { GenreUuid } from "../../schemas/ids";

export const genreEndpoints = {
  reference: {
    list: () => "genres/",
    detail: (id: GenreUuid) => `genres/${id}/`,
    overview: (id: GenreUuid) => `genres/${id}/overview/`,
    update: (id: GenreUuid) => `genres/${id}/`,
    delete: (id: GenreUuid) => `genres/${id}/`,
  },
  declare: () => "curation/genres/",
  cancelDeclaration: (itemId: string) => `curation/genres/${encodeURIComponent(itemId)}/`,
  tree: () => "genres/tree/",
  selectionCounts: () => "genres/selection-counts/",
  groupedSelectionCounts: () => "genres/selection-counts/grouped/",
  search: () => "genres/search/",
  regionLexicon: () => "regions/map/genres/",
};
