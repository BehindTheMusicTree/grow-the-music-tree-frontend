import { Inter } from "next/font/google";
import type { Metadata, Viewport } from "next";
import { APP_NAME } from "@constants/app";
import growTheMusicTreeOgImage from "@behindthemusictree/brand/banners/grow-the-music-tree/grow-the-music-tree-banner-og.png";
import growTheMusicTreePngIcon from "@behindthemusictree/brand/favicons/grow-the-music-tree/icon-192.png";
import growTheMusicTreeFavicon from "@behindthemusictree/brand/favicons/grow-the-music-tree/favicon.svg";
import { HOME_ICON_180_URL } from "@constants/home-screen-icons";
import { publicEnv } from "@lib/env";
import "./globals.css";
import "@behindthemusictree/brand/styles";
import "@behindthemusictree/brand/styles/icon-links.css";
import "@behindthemusictree/grow-ui/genre-tree/styles.css";

const pngIconUrl = typeof growTheMusicTreePngIcon === "string" ? growTheMusicTreePngIcon : growTheMusicTreePngIcon.src;
const faviconUrl = typeof growTheMusicTreeFavicon === "string" ? growTheMusicTreeFavicon : growTheMusicTreeFavicon.src;
const ogImageUrl = typeof growTheMusicTreeOgImage === "string" ? growTheMusicTreeOgImage : growTheMusicTreeOgImage.src;
const description = "The ultimate community-driven platform for exploring musical genres";
const ogImageAlt = "GrowTheMusicTree logo";

export const metadata: Metadata = {
  metadataBase: new URL(publicEnv.NEXT_PUBLIC_GROW_SITE_ORIGIN),
  title: APP_NAME,
  description,
  openGraph: {
    type: "website",
    siteName: APP_NAME,
    title: APP_NAME,
    description,
    images: [{ url: ogImageUrl, width: 1200, height: 630, type: "image/png", alt: ogImageAlt }],
  },
  twitter: {
    card: "summary_large_image",
    title: APP_NAME,
    description,
    images: [{ url: ogImageUrl, alt: ogImageAlt }],
  },
  icons: {
    icon: [
      { url: pngIconUrl, type: "image/png", sizes: "192x192" },
      { url: faviconUrl, type: "image/svg+xml" },
    ],
    shortcut: faviconUrl,
    apple: [{ url: HOME_ICON_180_URL, sizes: "180x180", type: "image/png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
};

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  preload: false,
  fallback: ["system-ui", "sans-serif"],
});

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className={inter.className}>
        {children}
      </body>
    </html>
  );
}
