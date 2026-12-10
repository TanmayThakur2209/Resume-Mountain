import type { HealthData, ReadyData } from "../../../shared/schemas/api.ts";
import { apiClient } from "./client";

export const healthApi = {
  health: (signal?: AbortSignal) => apiClient.get<HealthData>("/api/health", { signal }),
  ready: (signal?: AbortSignal) => apiClient.get<ReadyData>("/api/ready", { signal }),
};
