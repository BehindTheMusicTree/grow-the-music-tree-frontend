export const ABOUT_HREF = "/?about";

export const PATHS = {
  ARTIST: (uuid: string) => `/?artist=${encodeURIComponent(uuid)}`,
  SONG: (uuid: string) => `/?song=${encodeURIComponent(uuid)}`,
};

export const GENEALOGY_HREF = "/genealogy";

export const ADMIN_HREF = "/admin";

export const REGION_MAP_HREF = "/map";

export const PLAYER_EXPANDED_PARAM = "player";
