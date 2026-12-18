import { Inter } from "next/font/google";
import type { Metadata, Viewport } from "next";
import { APP_NAME } from "@constants/app";
import growTheMusicTreePngIcon from "@behindthemusictree/brand/favicons/grow-the-music-tree/icon-192.png";
import growTheMusicTreeFavicon from "@behindthemusictree/brand/favicons/grow-the-music-tree/favicon.svg";
import { HOME_ICON_180_URL } from "@constants/home-screen-icons";
import "./globals.css";
import "@behindthemusictree/brand/styles";
import "@behindthemusictree/brand/styles/icon-links.css";
import "@behindthemusictree/grow-ui/genre-tree/styles.css";

const pngIconUrl = typeof growTheMusicTreePngIcon === "string" ? growTheMusicTreePngIcon : growTheMusicTreePngIcon.src;
const faviconUrl = typeof growTheMusicTreeFavicon === "string" ? growTheMusicTreeFavicon : growTheMusicTreeFavicon.src;

export const metadata: Metadata = {
  title: APP_NAME,
  description: "The ultimate community-driven platform for exploring musical genres",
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
