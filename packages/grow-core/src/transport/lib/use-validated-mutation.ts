/**
 * React Query mutation hook with Zod validation for input and output, and form error handling.
 *
 * - Validates `variables` with `inputSchema` before calling `mutationFn`; on failure sets
 *   `formErrors` and throws so the mutation is not sent.
 * - Validates the API response with `outputSchema`; on failure sets `formErrors` and throws.
 * - If the API returns an error with a `.json` body shaped like
 *   `{ details: { fieldErrors: Record<string, { message: string; code?: string }[]> } }`, those are mapped
 *   into `formErrors` for display.
 *
 * @returns The same object as `useMutation` plus `formErrors: { field: string; message: string; code?: string }[]`.
 */
import { useMutation, UseMutationOptions } from "@tanstack/react-query";
import { useState } from "react";
import { z } from "zod";

type FieldError = {
  field: string;
  message: string;
  code?: string;
};

type ValidatedMutationOptions<TData, TError, TVariables, TContext> = Omit<
  UseMutationOptions<TData, TError, TVariables, TContext>,
  "mutationFn"
> & {
  inputSchema: z.ZodType<TVariables, unknown>;
  outputSchema: z.ZodType<TData, unknown>;
  mutationFn: (data: TVariables) => Promise<unknown>;
};

export function useValidatedMutation<TData, TError = Error, TVariables = unknown, TContext = unknown>({
  inputSchema,
  outputSchema,
  mutationFn,
  ...options
}: ValidatedMutationOptions<TData, TError, TVariables, TContext>) {
  const [formErrors, setFormErrors] = useState<FieldError[]>([]);

  const validatedMutation = useMutation<TData, TError, TVariables, TContext>({
    ...options,
    mutationFn: async (data) => {
      setFormErrors([]);
      const parsedInput = inputSchema.safeParse(data);
      if (!parsedInput.success) {
        const fieldErrors = parsedInput.error.issues.map((error) => ({
          field: error.path.map(String).join("."),
          message: error.message,
        }));
        setFormErrors(fieldErrors);
        throw new Error("Invalid input data");
      }

      try {
        const response = await mutationFn(parsedInput.data);
        const parsedOutput = outputSchema.safeParse(response);
        if (!parsedOutput.success) {
          console.error("Output validation failed:", parsedOutput.error);
          setFormErrors([{ field: "form", message: "Invalid response from server" }]);
          throw new Error("Invalid response from server");
        }
        return parsedOutput.data;
      } catch (error) {
        if (error instanceof Error && "json" in error) {
          try {
            const errorResponse = z
              .object({
                details: z.object({
                  fieldErrors: z.record(
                    z.string(),
                    z.array(z.object({ message: z.string(), code: z.string().optional() })),
                  ),
                }),
              })
              .parse((error as unknown as { json: unknown }).json);

            setFormErrors(
              Object.entries(errorResponse.details.fieldErrors || {}).flatMap(([field, errors]) =>
                errors.map((err) => ({
                  field,
                  message: err.message,
                  ...(err.code === undefined ? {} : { code: err.code }),
                })),
              ),
            );
          } catch (parseError) {
            console.error("Failed to parse error response:", parseError);
            setFormErrors([{ field: "form", message: "An error occurred" }]);
          }
        }
        throw error;
      }
    },
  });

  return { ...validatedMutation, formErrors };
}
