import { z } from "zod";

export const fieldErrorsBodySchema = z.object({
  details: z.object({
    fieldErrors: z.record(z.string(), z.array(z.object({ message: z.string(), code: z.string().optional() }))),
  }),
});

export const hasFieldErrors = (json: unknown) => fieldErrorsBodySchema.safeParse(json).success;
