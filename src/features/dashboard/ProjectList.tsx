import { ArrowUpRight, MoreHorizontal } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Progress } from "@/components/ui/progress";
import { activeProjects } from "@/features/dashboard/mock-data";

const marks: Record<string, string> = { sage: "border-[#d9e2d6] bg-[#e5ece1] text-[#5a7359]", ochre: "border-[#e9decc] bg-[#f2e9db] text-[#997a4f]", plum: "border-[#e3dadd] bg-[#eee7e9] text-[#826b77]", blue: "border-[#d7e1e1] bg-[#e4eaeb] text-[#637b7b]" };

export function ProjectList() {
  return <Card className="min-w-0 gap-0 rounded-[14px] border-line bg-[#fbfaf6] py-0 shadow-[0_2px_5px_rgba(59,65,52,0.02)]">
    <CardHeader className="flex grid-cols-1 items-center justify-between gap-2 px-[18px] pb-[11px] pt-[17px]">
      <div><div className="mb-1.5 flex items-center gap-2 font-mono text-xs tracking-[0.1em] text-[#858b80]">IN MOTION <span className="size-1.5 rounded-full bg-[#92a88e]" /></div><CardTitle className="text-lg font-semibold tracking-[-0.025em] text-[#3d453b]">Active projects</CardTitle></div>
      <Button asChild className="h-9 gap-1.5 px-2 text-sm text-[#71816d] hover:text-[#506b53]" variant="ghost"><Link to="/projects">View all <ArrowUpRight aria-hidden="true" size={17} /></Link></Button>
    </CardHeader>
    <CardContent className="min-w-0 px-[18px] pb-[7px] max-[680px]:px-[14px]">
      {activeProjects.map((project) => <article className="flex min-h-[82px] items-center gap-3 border-t border-[#eeece5] py-3 max-[680px]:gap-[9px]" key={project.name}>
        <div className={`flex size-10 shrink-0 items-center justify-center rounded-[10px] border font-mono text-sm font-semibold ${marks[project.color]}`}>{project.initials}</div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center justify-between gap-2 max-[680px]:items-start max-[680px]:flex-col max-[680px]:gap-1"><h3 className="overflow-hidden text-ellipsis whitespace-nowrap text-sm font-semibold text-[#4a5048]">{project.name}</h3><Badge className={`rounded-full border px-2 py-1 text-xs font-medium whitespace-nowrap ${project.color === "sage" ? "border-[#e3e6dc] bg-[#edf2e9] text-[#688065]" : project.color === "ochre" ? "border-[#e9e1d1] bg-[#f3eee3] text-[#947e57]" : "border-[#e8dfe2] bg-[#f2ebed] text-[#927b84]"}`}>{project.stage}</Badge></div>
          <p className="my-1 mb-2 text-xs text-[#858b80]">{project.company}<span className="mx-1.5">·</span>{project.applicants} applications</p>
          <div className="flex max-w-[380px] items-center gap-2"><Progress aria-label={`${project.name}: ${project.progress}% progress (mock data)`} className="h-1.5 bg-[#ecebe4] [&_[data-slot=progress-indicator]]:bg-sage" value={project.progress} /><span className="w-9 font-mono text-xs text-[#747a70]">{project.progress}%</span></div>
        </div>
        <span className="whitespace-nowrap text-xs text-[#a0a399] max-[1120px]:hidden">{project.updated}</span>
        <Button aria-label={`More options for ${project.name} (not available in this foundation)`} className="size-7 text-[#a3a59d] max-[680px]:hidden" disabled size="icon" variant="ghost"><MoreHorizontal aria-hidden="true" size={18} /></Button>
      </article>)}
    </CardContent>
  </Card>;
}
