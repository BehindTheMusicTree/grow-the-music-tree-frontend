import { z } from "zod";

const sampleRate = (fallback: number) => z.coerce.number().min(0).max(1).default(fallback);

const PublicEnvSchema = z.object({
  NEXT_PUBLIC_CONTACT_EMAIL: z.string().email(),
  NEXT_PUBLIC_AUDIOMETA_URL: z.string().url().optional(),
  NEXT_PUBLIC_GROW_SITE_ORIGIN: z
    .string()
    .url()
    .refine((value) => {
      if (!URL.canParse(value)) return false;
      const url = new URL(value);
      return url.pathname === "/" && !url.search && !url.hash && !url.username && !url.password;
    }, "must be an origin without path, query, fragment or credentials")
    .transform((value) => new URL(value).origin),
  NEXT_PUBLIC_TILES_BASE_URL: z.string().url().transform((value) => value.replace(/\/+$/, "")),
  NEXT_PUBLIC_APP_VERSION: z.string().min(1).optional(),
  NEXT_PUBLIC_SENTRY_IS_ACTIVE: z.enum(["true", "false"]).optional(),
  NEXT_PUBLIC_SENTRY_DSN: z.string().url().optional(),
  NEXT_PUBLIC_SENTRY_ENVIRONMENT: z.enum(["staging", "production"]).optional(),
  NEXT_PUBLIC_SENTRY_RELEASE: z.string().min(1).optional(),
  NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: sampleRate(0.1),
  NEXT_PUBLIC_SENTRY_REPLAY_SESSION_SAMPLE_RATE: sampleRate(0.1),
  NEXT_PUBLIC_SENTRY_REPLAY_ON_ERROR_SAMPLE_RATE: sampleRate(1.0),
  NEXT_PUBLIC_UMAMI_WEBSITE_ID: z.string().uuid().optional(),
  NEXT_PUBLIC_UMAMI_ORIGIN: z
    .string()
    .url()
    .transform((value) => new URL(value).origin)
    .optional(),
}).refine((env) => env.NEXT_PUBLIC_SENTRY_IS_ACTIVE !== "true" || Boolean(env.NEXT_PUBLIC_SENTRY_DSN), {
  message: "NEXT_PUBLIC_SENTRY_DSN is required when NEXT_PUBLIC_SENTRY_IS_ACTIVE is true",
  path: ["NEXT_PUBLIC_SENTRY_DSN"],
}).refine((env) => env.NEXT_PUBLIC_SENTRY_IS_ACTIVE !== "true" || Boolean(env.NEXT_PUBLIC_SENTRY_ENVIRONMENT), {
  message: "NEXT_PUBLIC_SENTRY_ENVIRONMENT is required when NEXT_PUBLIC_SENTRY_IS_ACTIVE is true",
  path: ["NEXT_PUBLIC_SENTRY_ENVIRONMENT"],
}).refine((env) => env.NEXT_PUBLIC_SENTRY_IS_ACTIVE !== "true" || Boolean(env.NEXT_PUBLIC_SENTRY_RELEASE), {
  message: "NEXT_PUBLIC_SENTRY_RELEASE is required when NEXT_PUBLIC_SENTRY_IS_ACTIVE is true",
  path: ["NEXT_PUBLIC_SENTRY_RELEASE"],
}).refine((env) => Boolean(env.NEXT_PUBLIC_UMAMI_WEBSITE_ID) === Boolean(env.NEXT_PUBLIC_UMAMI_ORIGIN), {
  message: "NEXT_PUBLIC_UMAMI_WEBSITE_ID and NEXT_PUBLIC_UMAMI_ORIGIN must be set together",
  path: ["NEXT_PUBLIC_UMAMI_WEBSITE_ID"],
});

// Each var is referenced literally: Next only inlines `process.env.NEXT_PUBLIC_*` into client
// bundles when the full name appears in source.
const parsed = PublicEnvSchema.safeParse({
  NEXT_PUBLIC_CONTACT_EMAIL: process.env.NEXT_PUBLIC_CONTACT_EMAIL,
  NEXT_PUBLIC_AUDIOMETA_URL: process.env.NEXT_PUBLIC_AUDIOMETA_URL || undefined,
  NEXT_PUBLIC_GROW_SITE_ORIGIN: process.env.NEXT_PUBLIC_GROW_SITE_ORIGIN,
  NEXT_PUBLIC_TILES_BASE_URL: process.env.NEXT_PUBLIC_TILES_BASE_URL,
  NEXT_PUBLIC_APP_VERSION: process.env.NEXT_PUBLIC_APP_VERSION || undefined,
  NEXT_PUBLIC_SENTRY_IS_ACTIVE: process.env.NEXT_PUBLIC_SENTRY_IS_ACTIVE || undefined,
  NEXT_PUBLIC_SENTRY_DSN: process.env.NEXT_PUBLIC_SENTRY_DSN || undefined,
  NEXT_PUBLIC_SENTRY_ENVIRONMENT: process.env.NEXT_PUBLIC_SENTRY_ENVIRONMENT || undefined,
  NEXT_PUBLIC_SENTRY_RELEASE: process.env.NEXT_PUBLIC_SENTRY_RELEASE || undefined,
  NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE: process.env.NEXT_PUBLIC_SENTRY_TRACES_SAMPLE_RATE || undefined,
  NEXT_PUBLIC_SENTRY_REPLAY_SESSION_SAMPLE_RATE: process.env.NEXT_PUBLIC_SENTRY_REPLAY_SESSION_SAMPLE_RATE || undefined,
  NEXT_PUBLIC_SENTRY_REPLAY_ON_ERROR_SAMPLE_RATE: process.env.NEXT_PUBLIC_SENTRY_REPLAY_ON_ERROR_SAMPLE_RATE || undefined,
  NEXT_PUBLIC_UMAMI_WEBSITE_ID: process.env.NEXT_PUBLIC_UMAMI_WEBSITE_ID || undefined,
  NEXT_PUBLIC_UMAMI_ORIGIN: process.env.NEXT_PUBLIC_UMAMI_ORIGIN || undefined,
});

if (!parsed.success) {
  throw new Error(`Invalid public environment variables:\n${formatIssues(parsed.error)}`);
}

export const publicEnv = parsed.data;

export function formatIssues(error: z.ZodError): string {
  return error.issues.map((issue) => `  ${issue.path.join(".")}: ${issue.message}`).join("\n");
}
