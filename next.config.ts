import path from "path";
import type { NextConfig } from "next";
import { withSentryConfig } from "@sentry/nextjs";
import { version } from "./package.json";
import { publicEnv } from "./src/lib/env";

function requiredForUpload(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is required when SENTRY_UPLOAD=true`);
  return value;
}

const nextConfig: NextConfig = {
  output: "standalone",
  env: { NEXT_PUBLIC_APP_VERSION: version },
  images: { unoptimized: true },
  reactStrictMode: false,
  transpilePackages: ["@behindthemusictree/grow-core", "@behindthemusictree/grow-ui", "@behindthemusictree/genre-tree-view", "@behindthemusictree/region-map"],
  agentRules: false,
  async rewrites() {
    const origin = publicEnv.NEXT_PUBLIC_UMAMI_ORIGIN;
    if (!origin) return [];
    return [
      { source: "/stats/script.js", destination: `${origin}/script.js` },
      { source: "/stats/api/send", destination: `${origin}/api/send` },
    ];
  },
  turbopack: {
    root: path.resolve(__dirname),
    resolveAlias: {
      "@app": "./src/app",
      "@actions": "./src/app/actions",
      "@assets": "./src/assets",
      "@components": "./src/components",
      "@contexts": "./src/contexts",
      "@hooks": "./src/hooks",
      "@layouts": "./src/layouts",
      "@lib": "./src/lib",
      "@models": "./src/models",
      "@utils": "./src/lib/utils",
    },
  },
};

// Source maps exist only for the Sentry upload build: they are uploaded privately, then deleted
// from the output, so the browser never receives them. Other builds emit none.
const uploadSourceMaps = process.env.SENTRY_UPLOAD === "true";

export default uploadSourceMaps
  ? withSentryConfig(nextConfig, {
      org: requiredForUpload("SENTRY_ORG"),
      project: requiredForUpload("SENTRY_PROJECT"),
      authToken: requiredForUpload("SENTRY_AUTH_TOKEN"),
      release: { name: requiredForUpload("NEXT_PUBLIC_SENTRY_RELEASE") },
      sourcemaps: { deleteSourcemapsAfterUpload: true },
      telemetry: false,
      errorHandler: (error) => {
        throw error;
      },
    })
  : nextConfig;
