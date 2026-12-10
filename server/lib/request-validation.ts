import { ZodError, type ZodType } from "zod";
import { ApiError } from "./api-error.ts";

export function validateRequest<TSchema extends ZodType>(schema: TSchema, input: unknown) {
  try {
    return schema.parse(input);
  } catch (error) {
    if (error instanceof ZodError) {
      throw new ApiError(400, "invalid_request", "Request data did not match the expected schema.");
    }
    throw error;
  }
}
