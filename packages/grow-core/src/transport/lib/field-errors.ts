import { z } from "zod";

export const fieldErrorsBodySchema = z.object({
  details: z.object({
    fieldErrors: z.record(z.string(), z.array(z.object({ message: z.string(), code: z.string().optional() }))),
  }),
});

export const hasFieldErrors = (json: unknown) => fieldErrorsBodySchema.safeParse(json).success;

/** The backend's messages carried by an error whose own message is generic; empty when it has none. */
export const fieldErrorMessages = (error: Error): string[] => {
  const body = fieldErrorsBodySchema.safeParse((error as Error & { json?: unknown }).json);
  if (!body.success) return [];
  return Object.values(body.data.details.fieldErrors).flatMap((errors) => errors.map(({ message }) => message));
};
