import type { HealthData, ReadyData } from "../../shared/schemas/api.ts";

export function getHealth(application: string, environment: string, now = new Date()): HealthData {
  return { status: "ok", application, environment, timestamp: now.toISOString() };
}

export function getReadiness(): ReadyData {
  return { status: "ready", dependencies: { database: "available" } };
}
