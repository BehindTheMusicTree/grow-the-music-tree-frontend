import type { MetadataRoute } from "next";
import { APP_NAME } from "@constants/app";
import { HOME_ICON_192_URL, HOME_ICON_512_URL } from "@constants/home-screen-icons";

// Home-screen artwork is opaque black with the mark in the centre 78%, so the
// same PNG serves both the "any" and "maskable" purposes.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: APP_NAME,
    short_name: "Grow",
    icons: [
      { src: HOME_ICON_192_URL, sizes: "192x192", type: "image/png", purpose: "any" },
      { src: HOME_ICON_192_URL, sizes: "192x192", type: "image/png", purpose: "maskable" },
      { src: HOME_ICON_512_URL, sizes: "512x512", type: "image/png", purpose: "any" },
      { src: HOME_ICON_512_URL, sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
