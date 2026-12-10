import type { ErrorResponse, HealthResponse, ReadyResponse } from "../schemas/api.ts";

export type ApiSuccessResponse = HealthResponse | ReadyResponse;
export type ApiResponse = ApiSuccessResponse | ErrorResponse;
