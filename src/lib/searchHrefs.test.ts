import { describe, expect, it } from "vitest";
import { mapEntityHref, mapRegionHref, treeGenreHref, viewSwitchHref } from "./searchHrefs";

describe("searchHrefs", () => {
  it("keys the tree by genre entity uuid, and gives no link without one", () => {
    expect(treeGenreHref("pl-1")).toBe("/?genre=pl-1");
    expect(treeGenreHref(null)).toBeNull();
  });

  it("opens the map on a region, with the genre when there is one", () => {
    expect(mapRegionHref("Q142")).toBe("/map?region=Q142");
    expect(mapRegionHref("Q142", "g1")).toBe("/map?region=Q142&genre=g1");
  });

  it("carries the open genre, artist and song between views, and nothing else", () => {
    const params = new URLSearchParams("genre=g1&artist=a1&song=s1&zoom=rock&region=Q1&at=2,46,5");
    expect(viewSwitchHref("/map", params)).toBe("/map?genre=g1&artist=a1&song=s1");
    expect(viewSwitchHref("/", new URLSearchParams("artist=a1&at=2,46,5"))).toBe("/?artist=a1");
    expect(viewSwitchHref("/", new URLSearchParams("at=2,46,5"))).toBe("/");
  });

  it("restores the tree's remembered zoom and view on the way back, and never from the map query", () => {
    const mapParams = new URLSearchParams("genre=g1&at=2,46,5&region=Q1&view=1,2,3&zoom=rock");
    expect(viewSwitchHref("/", mapParams, { tree: { view: "12.0,34.0,1.50", zoom: null, layout: null, path: null } })).toBe(
      "/?genre=g1&view=12.0%2C34.0%2C1.50",
    );
    expect(viewSwitchHref("/", mapParams, { tree: { view: null, zoom: "rock", layout: null, path: null } })).toBe("/?genre=g1&zoom=rock");
    expect(viewSwitchHref("/", mapParams, { tree: { view: "12.0,34.0,1.50", zoom: "rock", layout: null, path: null } })).toBe(
      "/?genre=g1&zoom=rock&view=12.0%2C34.0%2C1.50",
    );
    expect(viewSwitchHref("/", mapParams, { tree: { view: null, zoom: null, layout: null, path: null } })).toBe("/?genre=g1");
  });

  it("restores the remembered layout, and the path only to the genre it leads to", () => {
    const tree = { view: null, zoom: null, layout: "merged", path: "root.g1" };
    expect(viewSwitchHref("/", new URLSearchParams("genre=g1"), { tree })).toBe(
      "/?genre=g1&layout=merged&path=root.g1",
    );
    expect(viewSwitchHref("/", new URLSearchParams("genre=g2"), { tree })).toBe("/?genre=g2&layout=merged");
    expect(viewSwitchHref("/", new URLSearchParams(), { tree })).toBe("/?layout=merged");
  });

  it("keeps the remembered framing out of the map and out of links that do not restore it", () => {
    const framing = { view: "12.0,34.0,1.50", zoom: "rock", layout: null, path: null };
    expect(viewSwitchHref("/map", new URLSearchParams("genre=g1"), { tree: framing })).toBe("/map?genre=g1");
    expect(viewSwitchHref("/", new URLSearchParams("genre=g1"))).toBe("/?genre=g1");
  });

  it("returns the remembered map camera only to the same selection", () => {
    const snapshot = { at: "2,46,3", genre: "g1", artist: null, song: null };
    const tree = new URLSearchParams("genre=g1&at=9,9,9&view=1,2,3");
    expect(viewSwitchHref("/map", tree, { map: snapshot })).toBe("/map?genre=g1&at=2%2C46%2C3");
    expect(viewSwitchHref("/map", new URLSearchParams("genre=g2"), { map: snapshot })).toBe("/map?genre=g2");
    expect(viewSwitchHref("/map", new URLSearchParams("genre=g1&artist=a1"), { map: snapshot })).toBe(
      "/map?genre=g1&artist=a1",
    );
    expect(viewSwitchHref("/map", new URLSearchParams(), { map: snapshot })).toBe("/map");
    expect(viewSwitchHref("/map", new URLSearchParams(), { map: { at: "2,46,3", genre: null, artist: null, song: null } })).toBe(
      "/map?at=2%2C46%2C3",
    );
    expect(viewSwitchHref("/map", new URLSearchParams(), { map: null })).toBe("/map");
  });

  it("never sends the map camera to the tree", () => {
    const snapshot = { at: "2,46,3", genre: null, artist: null, song: null };
    expect(viewSwitchHref("/", new URLSearchParams(), { map: snapshot })).toBe("/");
  });

  it("opens an artist or song on the map keeping the camera and replacing the other panel entities", () => {
    const params = new URLSearchParams("at=2,46,5&region=Q1&genre=g1&artist=a1");
    expect(mapEntityHref("song", "s1", params)).toBe("/map?at=2%2C46%2C5&region=Q1&song=s1");
    expect(mapEntityHref("artist", "a2", params)).toBe("/map?at=2%2C46%2C5&region=Q1&artist=a2");
  });
});
