import { expect, test } from "@playwright/test";
import { readFile } from "node:fs/promises";
import path from "node:path";

const brandDir = path.resolve("node_modules/@behindthemusictree/brand/src/favicons/grow-the-music-tree");

test("home-screen manifest and Apple icon are served as PNG", async ({ request }) => {
  const manifestResponse = await request.get("/manifest.webmanifest", { maxRedirects: 0 });
  expect(manifestResponse.status()).toBe(200);
  const manifest = await manifestResponse.json();
  expect(manifest.icons).toEqual([
    { src: expect.any(String), sizes: "192x192", type: "image/png", purpose: "any" },
    { src: expect.any(String), sizes: "192x192", type: "image/png", purpose: "maskable" },
    { src: expect.any(String), sizes: "512x512", type: "image/png", purpose: "any" },
    { src: expect.any(String), sizes: "512x512", type: "image/png", purpose: "maskable" },
  ]);

  const home = await request.get("/", { maxRedirects: 0 });
  const appleLink = (await home.text()).match(/<link[^>]*apple-touch-icon[^>]*>/)?.[0];
  const appleHref = appleLink?.match(/href="([^"]+)"/)?.[1];
  expect(appleHref, "apple-touch-icon link in /").toBeTruthy();

  const cases = [
    { src: appleHref!, file: "home-180.png" },
    { src: manifest.icons[0].src, file: "home-192.png" },
    { src: manifest.icons[2].src, file: "home-512.png" },
  ];
  for (const { src, file } of cases) {
    const response = await request.get(src, { maxRedirects: 0 });
    expect(response.status(), src).toBe(200);
    expect(response.headers()["content-type"], src).toBe("image/png");
    expect(Buffer.from(await response.body()).equals(await readFile(path.join(brandDir, file))), src).toBe(true);
  }
});
