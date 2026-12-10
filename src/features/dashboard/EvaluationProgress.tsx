import { Clock3, MoveUpRight } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { evaluationBatches } from "@/features/dashboard/mock-data";

export function EvaluationProgress() {
  return <Card className="min-w-0 gap-0 rounded-[14px] border-line bg-[#fbfaf6] py-0 shadow-[0_2px_5px_rgba(59,65,52,0.02)]">
    <CardHeader className="flex grid-cols-1 items-center justify-between gap-2 px-[18px] pb-[11px] pt-[17px] max-[680px]:px-[14px]">
      <div><div className="mb-1.5 font-mono text-xs tracking-[0.1em] text-[#858b80]">BATCH SNAPSHOT</div><CardTitle className="text-lg font-semibold tracking-[-0.025em] text-[#3d453b]">Evaluation progress</CardTitle></div>
      <span className="flex size-10 items-center justify-center rounded-lg bg-[#f0eee5] text-[#8b8d7c]"><Clock3 aria-hidden="true" size={19} /></span>
    </CardHeader>
    <CardContent className="px-[18px] pb-[13px] max-[680px]:px-[14px]">
      <div className="mb-4 flex items-center gap-2 rounded-lg border border-[#eee7d9] bg-[#f5f1e7] px-3 py-2.5 text-xs text-[#806f4f]"><span className="flex size-4 shrink-0 items-center justify-center rounded-full border border-[#caba9e] font-serif text-xs">i</span><span>Sample progress only · no evaluations are running</span></div>
      {evaluationBatches.map((batch) => <div className="mb-[15px]" key={batch.project}>
        <div className="mb-2 flex items-center justify-between text-sm text-[#62695e]"><span>{batch.project}</span><strong className="font-mono text-sm font-medium text-[#667a62]">{batch.value}%</strong></div>
        <Progress aria-label={`${batch.project}: ${batch.value}% completed (mock data)`} className="h-1.5 bg-[#ecebe4] [&_[data-slot=progress-indicator]]:bg-sage" value={batch.value} />
        <div className="mt-1.5 flex justify-between text-xs text-[#999d94]"><span>{batch.reviewed} of {batch.total} profiles reviewed</span><span>{batch.total - batch.reviewed} remaining</span></div>
      </div>)}
      <Button asChild className="mt-1 h-10 w-full justify-start rounded-none border-t border-[#eeece5] px-0 text-sm text-[#71816d]" variant="ghost"><Link to="/evaluations">Explore evaluation workspace <MoveUpRight aria-hidden="true" size={17} /></Link></Button>
    </CardContent>
  </Card>;
}
