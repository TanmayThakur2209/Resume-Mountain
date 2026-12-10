import { Bell, Menu, Search } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";

type TopbarProps = { mobileOpen: boolean; onMenuClick: () => void };

export function Topbar({ mobileOpen, onMenuClick }: TopbarProps) {
  return <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-line bg-paper/90 px-[42px] backdrop-blur-xl max-[1120px]:px-7 max-[680px]:h-[61px] max-[680px]:px-4">
    <div className="flex items-center gap-4 max-[680px]:gap-2">
      <Button aria-controls="main-sidebar" aria-expanded={mobileOpen} aria-label="Open navigation menu" className="hidden max-[680px]:inline-flex max-[680px]:size-[34px]" onClick={onMenuClick} size="icon" variant="ghost"><Menu aria-hidden="true" size={19} /></Button>
      <Breadcrumbs />
    </div>
    <div className="flex items-center gap-3 max-[680px]:gap-1">
      <label className="flex h-10 w-[240px] items-center gap-2 rounded-lg border border-[#e9e7de] bg-[#f3f2eb] px-3 text-[#858b80] max-[680px]:h-9 max-[680px]:w-9 max-[680px]:border-0 max-[680px]:bg-transparent max-[680px]:px-2">
        <Search aria-hidden="true" size={17} /><input aria-label="Search is not connected in this foundation" className="w-full min-w-0 bg-transparent text-sm text-[#525a50] outline-none placeholder:text-[#858b80] max-[680px]:hidden" placeholder="Search workspace" readOnly />
      </label>
      <Button aria-label="Notifications are not connected in this foundation" className="text-[#62695e]" disabled size="icon" variant="ghost"><Bell aria-hidden="true" size={19} /></Button>
      <div className="mx-1 h-7 w-px bg-[#e1dfd5] max-[680px]:hidden" />
      <div aria-label="Tanmay Thakur, workspace owner placeholder" className="flex items-center gap-2" role="img"><span className="flex size-9 items-center justify-center rounded-full border border-[#ddc9b1] bg-[#e7d8c5] font-mono text-xs font-semibold text-[#6e5743]">TT</span><span className="text-sm font-medium text-[#535a50] max-[680px]:hidden">Tanmay Thakur</span></div>
    </div>
  </header>;
}
