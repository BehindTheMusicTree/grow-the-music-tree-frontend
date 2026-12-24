import { z } from "zod";

import { GenreUuidSchema } from "../ids";

export const CriteriaCreationSchema = z.object({
  name: z.string().trim().min(1, "Name is required").max(256, "Name is limited to 256 characters"),
  parent: GenreUuidSchema,
});

export type CriteriaCreationValues = z.infer<typeof CriteriaCreationSchema>;
