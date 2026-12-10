import { ArrowDownRight, ArrowUpRight, Minus } from "lucide-react";
import { Card, CardContent } from "@/components/ui/card";
import type { overviewMetrics } from "@/features/dashboard/mock-data";

type Metric = (typeof overviewMetrics)[number];
const trendIcons = { up: ArrowUpRight, down: ArrowDownRight, neutral: Minus, attention: ArrowUpRight };

export function MetricCard({ label, value, detail, trend }: Metric) {
  const TrendIcon = trendIcons[trend];
  return <Card className="gap-0 rounded-[13px] border-line bg-[#fbfaf6] py-0 shadow-[0_2px_5px_rgba(59,65,52,0.02)] transition duration-200 hover:-translate-y-0.5 hover:border-[#d5dbcf]">
    <CardContent className="px-5 pb-5 pt-5 max-[390px]:p-4">
      <div className="flex items-center justify-between"><span className="text-sm font-medium text-[#62695e]">{label}</span><span aria-hidden="true" className={`flex size-9 items-center justify-center rounded-lg ${trend === "attention" ? "bg-[#f4ebdc] text-[#a58251]" : "bg-[#edf0e8] text-[#718670]"}`}><TrendIcon size={18} strokeWidth={2} /></span></div>
      <div className="mt-2 text-[32px] font-medium leading-tight tracking-[-0.045em] text-[#363e35]">{value}</div>
      <div className={`mt-1.5 text-xs text-[#858b80] ${trend === "up" ? "text-[#5f7c5c]" : trend === "attention" ? "text-[#8a704b]" : ""}`}>{detail}</div>
    </CardContent>
  </Card>;
}
