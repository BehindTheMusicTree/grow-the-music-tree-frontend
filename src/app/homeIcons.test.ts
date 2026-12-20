import { describe, it, expect, vi } from "vitest";
import manifest from "./manifest";
import ogImage from "@behindthemusictree/brand/banners/grow-the-music-tree/grow-the-music-tree-banner-og.png";
import { metadata } from "./layout";
import { HOME_ICON_180_URL, HOME_ICON_192_URL, HOME_ICON_512_URL } from "@constants/home-screen-icons";

const ogImageUrl = typeof ogImage === "string" ? ogImage : ogImage.src;

vi.mock("next/font/google", () => ({
  Inter: () => ({ className: "inter" }),
}));

describe("home-screen icons", () => {
  it("uses the 180px black Grow PNG for the Apple touch icon", () => {
    expect(metadata.icons).toMatchObject({
      apple: [{ url: HOME_ICON_180_URL, sizes: "180x180", type: "image/png" }],
    });
  });

  it("keeps the transparent 192px PNG and SVG favicon for browser tabs", () => {
    expect(metadata.icons).toMatchObject({
      icon: [
        { type: "image/png", sizes: "192x192" },
        { type: "image/svg+xml" },
      ],
    });
  });

  it("advertises the Grow social card at its absolute URL for link previews", () => {
    expect(String(metadata.metadataBase)).toBe("https://grow-staging.example.org/");
    const image = { url: ogImageUrl, width: 1200, height: 630, alt: "GrowTheMusicTree logo" };
    expect(metadata.openGraph).toMatchObject({ siteName: "GrowTheMusicTree", images: [{ ...image, type: "image/png" }] });
    expect(metadata.twitter).toMatchObject({ card: "summary_large_image", images: [{ url: image.url, alt: image.alt }] });
  });

  it("declares the home-screen PNGs in a web manifest", () => {
    const result = manifest();
    expect(result.name).toBe("GrowTheMusicTree");
    expect(result.short_name).toBe("Grow");
    expect(result.icons).toEqual([
      { src: HOME_ICON_192_URL, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: HOME_ICON_192_URL, sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: HOME_ICON_512_URL, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: HOME_ICON_512_URL, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ]);
  });
});
