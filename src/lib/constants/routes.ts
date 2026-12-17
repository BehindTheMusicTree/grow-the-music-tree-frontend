export const ABOUT_HREF = "/?about";

export const PATHS = {
  ARTIST: (uuid: string) => `/?artist=${encodeURIComponent(uuid)}`,
  SONG: (uuid: string) => `/?song=${encodeURIComponent(uuid)}`,
};

export const GENEALOGY_HREF = "/genealogy";

export const ADMIN_HREF = "/admin";

export const REGION_MAP_HREF = "/map";

/** Pages that render the About panel themselves; elsewhere the About link leads to the tree. */
export const ABOUT_PAGE_PATHS: readonly string[] = ["/", REGION_MAP_HREF];

export const PLAYER_EXPANDED_PARAM = "player";
