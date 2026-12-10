import { Badge } from "@/components/ui/badge";

type StatusBadgeProps = { status: string };
const tone: Record<string, string> = {
  Open: "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]", Active: "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]", Reviewing: "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]", Shortlisted: "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]", Sent: "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]", Completed: "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]", New: "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]", Interview: "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]", Evaluating: "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]", "In progress": "border-[#dce6d8] bg-[#edf2e9] text-[#5d7759]",
  Draft: "border-[#e6dfd2] bg-[#f3eee4] text-[#8a7755]", Pending: "border-[#e6dfd2] bg-[#f3eee4] text-[#8a7755]", Scheduled: "border-[#e6dfd2] bg-[#f3eee4] text-[#8a7755]", "Needs review": "border-[#e6dfd2] bg-[#f3eee4] text-[#8a7755]", Queued: "border-[#e6dfd2] bg-[#f3eee4] text-[#8a7755]",
  Paused: "border-[#e6dcdf] bg-[#f3ebed] text-[#856b75]", Cancelled: "border-[#e6dcdf] bg-[#f3ebed] text-[#856b75]", Failed: "border-[#e6dcdf] bg-[#f3ebed] text-[#856b75]", "Not connected": "border-[#e5e3dc] bg-[#f2f1eb] text-[#7d8178]",
};

export function StatusBadge({ status }: StatusBadgeProps) {
  return <Badge variant="outline" className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${tone[status] ?? "border-[#e5e3dc] bg-[#f2f1eb] text-[#7d8178]"}`}>{status}</Badge>;
}
