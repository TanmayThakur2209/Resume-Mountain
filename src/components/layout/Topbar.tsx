import { Bell, Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/button";

type TopbarProps = { mobileOpen: boolean; onMenuClick: () => void };

export function Topbar({ mobileOpen, onMenuClick }: TopbarProps) {
  return <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-line bg-paper/85 px-[42px] backdrop-blur-xl max-[1120px]:px-7 max-[680px]:h-[61px] max-[680px]:px-4">
    <div className="flex items-center gap-[17px] max-[680px]:gap-[7px]">
      <Button aria-controls="main-sidebar" aria-expanded={mobileOpen} aria-label="Open navigation menu" className="hidden max-[680px]:inline-flex max-[680px]:size-[34px]" onClick={onMenuClick} size="icon" variant="ghost"><Menu aria-hidden="true" size={19} /></Button>
      <div className="flex items-center gap-2.5 text-sm text-[#989c92] max-[390px]:text-[13px]"><span className="max-[390px]:hidden">Workspace</span><span aria-hidden="true">/</span><strong className="font-semibold text-[#4b5249]">Overview</strong></div>
    </div>
    <div className="flex items-center gap-[13px] max-[680px]:gap-[5px]">
      <label className="flex h-[34px] w-[205px] items-center gap-2 rounded-[9px] border border-[#e9e7de] bg-[#f3f2eb] px-[9px] text-[#979b91] max-[680px]:w-[34px] max-[680px]:border-0 max-[680px]:bg-transparent max-[680px]:px-[5px]">
        <Search aria-hidden="true" size={16} /><input aria-label="Search (not connected in this foundation)" className="w-full min-w-0 bg-transparent text-[13px] text-[#71786d] outline-none placeholder:text-[#a1a49b] max-[680px]:hidden" placeholder="Search anything" readOnly /><kbd className="shrink-0 rounded border border-[#e5e3d9] bg-[#fbfaf6] px-1 text-xs font-mono text-[#969b91] max-[680px]:hidden">Ctrl K</kbd>
      </label>
      <Button aria-label="Notifications (not connected in this foundation)" className="text-[#73796f]" disabled size="icon" variant="ghost"><Bell aria-hidden="true" size={18} /></Button>
      <div className="mx-0.5 h-[26px] w-px bg-[#e1dfd5] max-[680px]:hidden" />
      <div aria-label="Tanmay Thakur, workspace owner (placeholder)" className="flex items-center gap-2 max-[680px]:ml-[3px]" role="img"><span className="flex size-[29px] items-center justify-center rounded-full border border-[#ddc9b1] bg-[#e7d8c5] font-mono text-xs font-semibold text-[#6e5743] max-[680px]:size-[31px]">TT</span><span className="text-[13px] font-medium text-[#62685f] max-[680px]:hidden">Tanmay Thakur</span></div>
    </div>
  </header>;
}
