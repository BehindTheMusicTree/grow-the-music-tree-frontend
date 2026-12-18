import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { HOME_ICON_192_URL, HOME_ICON_512_URL } from "./home-screen-icons";

const brandDir = path.resolve(__dirname, "../../../node_modules/@behindthemusictree/brand/src/favicons/grow-the-music-tree");

describe("home-screen icon copies", () => {
  it.each([
    [HOME_ICON_192_URL, "home-192.png"],
    [HOME_ICON_512_URL, "home-512.png"],
  ])("%s is byte-identical to the brand package", (url, name) => {
    const served = readFileSync(path.resolve(__dirname, "../../../public", url.slice(1)));
    expect(served.equals(readFileSync(path.join(brandDir, name)))).toBe(true);
  });
});
