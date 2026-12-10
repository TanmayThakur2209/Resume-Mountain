import { ArrowUpRight, FilePlus2 } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { recentActivity } from "@/features/dashboard/mock-data";

const avatars: Record<string, string> = { peach: "border-[#e8d9c9] bg-[#f2e5d8] text-[#987657]", blue: "border-[#d4dfe0] bg-[#e3eaeb] text-[#668084]", green: "border-[#d6e2d2] bg-[#e3ebe1] text-[#627b60]" };

export function RecentActivity() {
  return <Card className="min-w-0 gap-0 rounded-[14px] border-line bg-[#fbfaf6] py-0 shadow-[0_2px_5px_rgba(59,65,52,0.02)]">
    <CardHeader className="flex grid-cols-1 items-center justify-between gap-2 px-5 pb-3 pt-5 max-[680px]:px-4"><div><div className="mb-1.5 font-mono text-xs tracking-[0.1em] text-[#858b80]">THE LATEST</div><CardTitle className="text-lg font-semibold tracking-[-0.025em] text-[#3d453b]">Recent activity</CardTitle></div><Button asChild className="h-9 gap-1.5 px-2 text-sm text-[#71816d]" variant="ghost"><Link to="/applications">All activity <ArrowUpRight aria-hidden="true" size={17} /></Link></Button></CardHeader>
    <CardContent className="px-[18px] pb-[10px] max-[680px]:px-[14px]">
      {recentActivity.map((item) => <div className="flex min-h-[66px] items-center gap-3 border-t border-[#eeece5]" key={`${item.name}-${item.time}`}>
        <div className={`flex size-9 shrink-0 items-center justify-center rounded-full border font-mono text-xs ${avatars[item.color]}`}>{item.initials}</div>
        <div className="min-w-0 flex-1"><p className="mb-1 overflow-hidden text-ellipsis whitespace-nowrap text-sm text-[#747a70]"><strong className="font-semibold text-[#50584e]">{item.name}</strong> {item.action}</p><span className="text-xs text-[#858b80]">{item.project}</span></div>
        <time className="whitespace-nowrap text-xs text-[#a2a59c] max-[390px]:hidden">{item.time}</time>
      </div>)}
      <div className="flex items-center gap-2 border-t border-dashed border-[#e8e6de] py-3 pb-1 text-xs text-[#858b80]"><FilePlus2 aria-hidden="true" size={17} /><span>New activity will appear here when connected to live data.</span></div>
    </CardContent>
  </Card>;
}
