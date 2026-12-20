import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

describe("env", () => {
  beforeEach(() => {
    vi.resetModules();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("parses public env and applies Sentry sample rate defaults", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONTACT_EMAIL", "contact@example.com");
    const { publicEnv } = await import("@lib/env");
    expect(publicEnv.NEXT_PUBLIC_CONTACT_EMAIL).toBe("contact@example.com");
    expect(publicEnv.NEXT_PUBLIC_SENTRY_REPLAY_ON_ERROR_SAMPLE_RATE).toBe(1);
  });

  it("throws when NEXT_PUBLIC_CONTACT_EMAIL is missing", async () => {
    vi.stubEnv("NEXT_PUBLIC_CONTACT_EMAIL", "");
    await expect(import("@lib/env")).rejects.toThrow(/NEXT_PUBLIC_CONTACT_EMAIL/);
  });

  it("requires NEXT_PUBLIC_TILES_BASE_URL and drops its trailing slash", async () => {
    vi.stubEnv("NEXT_PUBLIC_TILES_BASE_URL", "https://tiles.example.org/");
    const { publicEnv } = await import("@lib/env");
    expect(publicEnv.NEXT_PUBLIC_TILES_BASE_URL).toBe("https://tiles.example.org");

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_TILES_BASE_URL", "");
    await expect(import("@lib/env")).rejects.toThrow(/NEXT_PUBLIC_TILES_BASE_URL/);
  });

  it("requires NEXT_PUBLIC_GROW_SITE_ORIGIN and keeps only its origin", async () => {
    vi.stubEnv("NEXT_PUBLIC_GROW_SITE_ORIGIN", "https://grow-staging.example.org/");
    const { publicEnv } = await import("@lib/env");
    expect(publicEnv.NEXT_PUBLIC_GROW_SITE_ORIGIN).toBe("https://grow-staging.example.org");

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_GROW_SITE_ORIGIN", "");
    await expect(import("@lib/env")).rejects.toThrow(/NEXT_PUBLIC_GROW_SITE_ORIGIN/);

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_GROW_SITE_ORIGIN", "https://grow.example.org/some/path");
    await expect(import("@lib/env")).rejects.toThrow(/NEXT_PUBLIC_GROW_SITE_ORIGIN/);
  });

  it("requires NEXT_PUBLIC_SENTRY_DSN only when Sentry is active", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_IS_ACTIVE", "true");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_RELEASE", "abc123");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    await expect(import("@lib/env")).rejects.toThrow(/NEXT_PUBLIC_SENTRY_DSN/);

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.de.sentry.io/2");
    const { publicEnv } = await import("@lib/env");
    expect(publicEnv.NEXT_PUBLIC_SENTRY_DSN).toBe("https://key@o1.ingest.de.sentry.io/2");

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_IS_ACTIVE", "false");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "");
    await expect(import("@lib/env")).resolves.toBeDefined();
  });

  it("requires Sentry environment and release only when Sentry is active", async () => {
    vi.stubEnv("NEXT_PUBLIC_SENTRY_IS_ACTIVE", "true");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_DSN", "https://key@o1.ingest.de.sentry.io/2");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_RELEASE", "abc123");
    await expect(import("@lib/env")).rejects.toThrow(/NEXT_PUBLIC_SENTRY_ENVIRONMENT/);

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "staging");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_RELEASE", "");
    await expect(import("@lib/env")).rejects.toThrow(/NEXT_PUBLIC_SENTRY_RELEASE/);

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "development");
    vi.stubEnv("NEXT_PUBLIC_SENTRY_RELEASE", "abc123");
    await expect(import("@lib/env")).rejects.toThrow(/NEXT_PUBLIC_SENTRY_ENVIRONMENT/);

    vi.resetModules();
    vi.stubEnv("NEXT_PUBLIC_SENTRY_ENVIRONMENT", "production");
    const { publicEnv } = await import("@lib/env");
    expect(publicEnv.NEXT_PUBLIC_SENTRY_ENVIRONMENT).toBe("production");
    expect(publicEnv.NEXT_PUBLIC_SENTRY_RELEASE).toBe("abc123");
  });

  it("parses server env when all required vars are set", async () => {
    vi.stubEnv("AUTH_SECRET", "secret");
    vi.stubEnv("AUTH_GOOGLE_ID", "id");
    vi.stubEnv("AUTH_GOOGLE_SECRET", "google-secret");
    vi.stubEnv("GROW_API_ORIGIN", "https://grow-api.example.org/");
    const { getServerEnv } = await import("@lib/env.server");
    expect(getServerEnv().GROW_API_ORIGIN).toBe("https://grow-api.example.org");
  });

  it("rejects a GROW_API_ORIGIN that carries a path", async () => {
    vi.stubEnv("AUTH_SECRET", "secret");
    vi.stubEnv("AUTH_GOOGLE_ID", "id");
    vi.stubEnv("AUTH_GOOGLE_SECRET", "google-secret");
    vi.stubEnv("GROW_API_ORIGIN", "https://grow-api.example.org/v1/");
    const { getServerEnv } = await import("@lib/env.server");
    expect(() => getServerEnv()).toThrow(/GROW_API_ORIGIN/);
  });

  it("throws naming every missing server var", async () => {
    vi.stubEnv("AUTH_SECRET", "");
    vi.stubEnv("AUTH_GOOGLE_ID", "");
    vi.stubEnv("AUTH_GOOGLE_SECRET", "");
    vi.stubEnv("GROW_API_ORIGIN", "");
    const { getServerEnv } = await import("@lib/env.server");
    expect(() => getServerEnv()).toThrow(/AUTH_SECRET[\s\S]*GROW_API_ORIGIN/);
  });
});
