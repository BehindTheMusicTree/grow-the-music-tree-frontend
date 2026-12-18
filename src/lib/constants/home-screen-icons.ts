import homeIcon180 from "@behindthemusictree/brand/favicons/grow-the-music-tree/home-180.png";

const urlOf = (icon: string | { src: string }) => (typeof icon === "string" ? icon : icon.src);

export const HOME_ICON_180_URL = urlOf(homeIcon180);
// Served from public/ (copied from brand by scripts/sync-home-icons.mjs): static image imports resolve to /server/assets inside route handlers, which next start does not serve.
export const HOME_ICON_192_URL = "/icons/grow/home-192.png";
export const HOME_ICON_512_URL = "/icons/grow/home-512.png";
