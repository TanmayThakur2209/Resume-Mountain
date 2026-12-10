import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, CalendarDays, CircleHelp, Sparkles } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { EvaluationProgress } from "@/features/dashboard/EvaluationProgress";
import { MetricCard } from "@/features/dashboard/MetricCard";
import { ProjectList } from "@/features/dashboard/ProjectList";
import { RecentActivity } from "@/features/dashboard/RecentActivity";
import { RecentProjects } from "@/features/dashboard/RecentProjects";
import { overviewMetrics } from "@/features/dashboard/mock-data";

export function DashboardPage() {
  const reduceMotion = useReducedMotion();
  const entrance = reduceMotion ? false : { opacity: 0, y: 10 };
  return <motion.div animate={{ opacity: 1, y: 0 }} initial={entrance} transition={{ duration: 0.35, ease: "easeOut" }}>
    <div className="mb-6 flex items-end justify-between max-[680px]:mb-[17px] max-[680px]:flex-col max-[680px]:items-start max-[680px]:gap-3.5">
      <div>
        <div className="flex items-center gap-2 font-mono text-xs tracking-[0.1em] text-[#858b80]"><span className="size-1.5 rounded-full bg-[#92a88e]" />THURSDAY, DECEMBER 11, 2026</div>
        <h1 className="my-2 mb-2 text-[clamp(32px,3vw,40px)] font-medium leading-[1.12] tracking-[-0.045em] text-ink max-[680px]:text-[32px]">Good morning, Tanmay<span className="text-[#829a7f]">.</span></h1>
        <p className="m-0 text-base text-[#747a70]">A thoughtful look at where your hiring stands today.</p>
      </div>
      <div className="flex items-center gap-[9px] pb-0.5 max-[680px]:w-full">
        <Badge className="gap-1.5 border border-[#e7ddca] bg-[#f1ebdf] px-3 py-1.5 font-mono text-xs font-medium text-[#8a7654]"><span className="size-1.5 rounded-full bg-[#bd996a]" />Mock data</Badge>
        <Button asChild className="h-10 gap-2 rounded-lg border-[#dfded4] bg-transparent px-3 text-sm text-[#656c62]" variant="outline"><Link to="/settings"><CircleHelp aria-hidden="true" size={18} />How this works</Link></Button>
      </div>
    </div>
    <section aria-label="Mock workspace overview metrics" className="grid grid-cols-4 gap-4 max-[880px]:grid-cols-2 max-[680px]:grid-cols-2 max-[680px]:gap-3 max-[360px]:grid-cols-1">
      {overviewMetrics.map((metric, index) => <motion.div animate={{ opacity: 1, y: 0 }} initial={reduceMotion ? false : { opacity: 0, y: 12 }} key={metric.label} transition={{ delay: 0.04 * index, duration: 0.3 }}><MetricCard {...metric} /></motion.div>)}
    </section>
    <section aria-labelledby="workspace-note-title" className="my-4 mb-5 flex items-center gap-4 rounded-xl border border-[#dce5d8] bg-[#e9eee5] px-5 py-4 max-[680px]:items-start">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-[10px] bg-[#dce6d8] text-[#5d795e]"><Sparkles aria-hidden="true" size={20} /></div>
      <div className="min-w-0 flex-1"><h2 id="workspace-note-title" className="m-0 mb-1 text-base font-semibold text-[#475846]">A clearer view of your people pipeline</h2><p className="m-0 text-sm text-[#707a6c]">This foundation uses sample figures to preview your workspace. No candidate data or AI evaluation is connected yet.</p></div>
      <div className="flex items-center gap-2 px-1 font-mono text-xs text-[#71836e] max-[680px]:hidden"><CalendarDays aria-hidden="true" size={18} /><span>Local workspace</span></div>
    </section>
    <div className="mt-4 grid grid-cols-[minmax(0,1.65fr)_minmax(285px,1fr)] gap-4 max-[880px]:grid-cols-1 max-[680px]:mt-3 max-[680px]:gap-3"><ProjectList /><EvaluationProgress /></div>
    <div className="mt-4 grid grid-cols-[minmax(0,1.15fr)_minmax(370px,1fr)] gap-4 max-[1120px]:grid-cols-[minmax(0,1.1fr)_minmax(320px,1fr)] max-[880px]:grid-cols-1 max-[680px]:mt-3 max-[680px]:gap-3"><RecentActivity /><RecentProjects /></div>
    <footer className="mt-[22px] flex items-center justify-between border-t border-[#e8e6de] px-px pt-[15px] font-mono text-sm tracking-[0.055em] text-[#9da095] max-[680px]:flex-col max-[680px]:items-start max-[680px]:gap-2 max-[680px]:leading-relaxed"><span>RESUME MOUNTAIN <span className="mx-[5px] text-[#c2c5ba]">/</span> FIND THE RIGHT PEOPLE BEYOND THE RESUME</span><Link className="inline-flex items-center gap-[5px] font-sans text-xs tracking-normal text-[#818d7c]" to="/fairness-audit">Built for thoughtful, fair decisions <ArrowRight aria-hidden="true" size={13} /></Link></footer>
  </motion.div>;
}
