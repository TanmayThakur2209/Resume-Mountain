import { and, eq } from "drizzle-orm";
import { evaluationBatchItems, evaluationBatches } from "../db/schema/evaluations.ts";

export async function refreshEvaluationBatchStatus(executor: any, organizationId: string, batchId: string): Promise<void> {
  const rows = await executor.select({ status: evaluationBatchItems.status }).from(evaluationBatchItems)
    .where(and(eq(evaluationBatchItems.organizationId, organizationId), eq(evaluationBatchItems.batchId, batchId)));
  const pending = rows.some((row: { status: string }) => row.status === "queued" || row.status === "processing");
  const completed = rows.filter((row: { status: string }) => row.status === "completed").length;
  const cancelled = rows.filter((row: { status: string }) => row.status === "cancelled").length;
  const status = pending ? "running" : completed === rows.length ? "completed" : completed > 0 ? "partially_completed" : cancelled === rows.length ? "cancelled" : "failed";
  await executor.update(evaluationBatches).set({ status, completedAt: pending ? null : new Date(), updatedAt: new Date() })
    .where(and(eq(evaluationBatches.organizationId, organizationId), eq(evaluationBatches.id, batchId)));
}
