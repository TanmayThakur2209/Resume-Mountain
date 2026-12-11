import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
import { recruitmentApi, type EvaluationBatchDetail } from "@/lib/api/recruitment";
import { RunResultCard } from "./RunResultCard";

export function ApplicationEvaluationHistory({ applicationId }: { applicationId: string }) {
  const [runs, setRuns] = useState<EvaluationBatchDetail["runs"]>([]);
  const [error, setError] = useState("");
  useEffect(() => { void recruitmentApi.applicationEvaluations(applicationId).then(setRuns).catch((e: unknown) => setError(e instanceof Error ? e.message : "Evaluation history could not be loaded.")); }, [applicationId]);
  return <Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardHeader><h2 className="m-0 text-lg font-semibold">Evaluation history</h2><p className="m-0 text-sm text-muted-foreground">Immutable runs pinned to the profile and rubric versions that were evaluated.</p></CardHeader><CardContent className="space-y-3">{error && <p role="alert" className="m-0 text-sm text-red-800">{error}</p>}{runs.length ? runs.map((run) => <RunResultCard key={run.id} run={run} showApplicationLink={false} showShortlistAction={false} />) : !error && <p className="m-0 text-sm text-muted-foreground">No evaluation runs have been saved for this application.</p>}</CardContent></Card>;
}
