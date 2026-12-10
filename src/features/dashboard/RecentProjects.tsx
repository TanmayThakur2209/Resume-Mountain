import { ArrowRight, BriefcaseBusiness } from "lucide-react";
import { Link } from "react-router-dom";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { recentProjects } from "@/features/dashboard/mock-data";

const marks: Record<string, string> = { sage: "border-[#d9e2d6] bg-[#e5ece1] text-[#5a7359]", ochre: "border-[#e9decc] bg-[#f2e9db] text-[#997a4f]", plum: "border-[#e3dadd] bg-[#eee7e9] text-[#826b77]", blue: "border-[#d7e1e1] bg-[#e4eaeb] text-[#637b7b]" };

export function RecentProjects() {
  return <Card className="min-w-0 gap-0 rounded-[14px] border-line bg-[#fbfaf6] py-0 shadow-[0_2px_5px_rgba(59,65,52,0.02)]">
    <CardHeader className="flex grid-cols-1 items-center justify-between gap-2 px-5 pb-3 pt-5 max-[680px]:px-4"><div><div className="mb-1.5 font-mono text-xs tracking-[0.1em] text-[#858b80]">YOUR PIPELINE</div><CardTitle className="text-lg font-semibold tracking-[-0.025em] text-[#3d453b]">Recent projects</CardTitle></div><Button asChild className="h-9 gap-1.5 px-2 text-sm text-[#71816d]" variant="ghost"><Link to="/projects">All projects <ArrowRight aria-hidden="true" size={17} /></Link></Button></CardHeader>
    <CardContent className="px-[18px] pb-2 max-[680px]:px-[14px]">
      {recentProjects.map((project) => <div className="flex min-h-[58px] items-center gap-3 border-t border-[#eeece5] max-[390px]:gap-2" key={project.title}>
        <div className={`flex size-9 shrink-0 items-center justify-center rounded-lg border font-mono text-xs font-semibold ${marks[project.color]}`}>{project.initials}</div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5"><strong className="text-sm font-semibold text-[#51584e]">{project.title}</strong><span className="text-xs text-[#858b80]">{project.company}</span></div>
        <span className="flex items-center gap-1.5 font-mono text-xs text-[#747a70]"><BriefcaseBusiness aria-hidden="true" size={16} />{project.count}</span>
        <Badge className={`rounded-full border px-2 py-1 text-xs font-medium ${project.status === "Draft" ? "border-[#e8e4d9] bg-[#f2efe8] text-[#8d8878]" : "border-[#e3e6dc] bg-[#edf2e9] text-[#688065]"}`}>{project.status}</Badge>
      </div>)}
    </CardContent>
  </Card>;
}
