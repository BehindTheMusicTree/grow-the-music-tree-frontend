import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import autoprefixer from "autoprefixer";
import tailwindcss from "tailwindcss";
import { defineConfig } from "vite";
import appTailwindConfig from "../../tailwind.config.js";

const fromHere = (path: string) => fileURLToPath(new URL(path, import.meta.url));

export default defineConfig({
  plugins: [react()],
  css: {
    postcss: {
      plugins: [
        // The app's tokens, scanning only what this playground builds.
        tailwindcss({
          ...appTailwindConfig,
          content: [
            fromHere("./index.html"),
            fromHere("./src/**/*.tsx"),
            fromHere("../../packages/region-map/src/**/*.tsx"),
            fromHere("./node_modules/@behindthemusictree/ui/dist/**/*.{js,cjs}"),
          ],
        }),
        autoprefixer(),
      ],
    },
  },
});
