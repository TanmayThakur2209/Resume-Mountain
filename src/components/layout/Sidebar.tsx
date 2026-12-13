import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { MountainMark } from "@/components/brand/MountainMark";
import { navigationItems } from "@/components/layout/navigation";
import { cn } from "@/lib/utils";

type SidebarProps = { mobileOpen: boolean; onNavigate: () => void };

export function Sidebar({ mobileOpen, onNavigate }: SidebarProps) {
  const [isMobile, setIsMobile] = useState(false);
  useEffect(() => {
    const media = window.matchMedia("(max-width: 680px)");
    const update = () => setIsMobile(media.matches);
    update(); media.addEventListener("change", update);
    return () => media.removeEventListener("change", update);
  }, []);
  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === "Escape") onNavigate(); };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onNavigate]);

  return <>
    {mobileOpen && <button aria-label="Close navigation menu" className="fixed inset-0 z-[25] bg-ink/25 min-[681px]:hidden" onClick={onNavigate} type="button" />}
    <aside aria-label="Main sidebar" id="main-sidebar" inert={isMobile && !mobileOpen ? true : undefined}
      className={cn("fixed inset-y-0 left-0 z-30 flex h-dvh w-[var(--sidebar-width)] flex-col overflow-hidden border-r border-line bg-[#f8f7f1] px-4 pb-[18px] pt-[26px] transition-transform duration-200 max-[1120px]:[--sidebar-width:222px] max-[680px]:[--sidebar-width:244px] max-[680px]:-translate-x-[102%] max-[680px]:shadow-[14px_0_36px_rgba(42,49,40,0.12)]", mobileOpen && "max-[680px]:translate-x-0")}>
      <div className="relative z-[1] flex shrink-0 items-center gap-[11px] px-2 pb-[26px]">
        <MountainMark className="h-10 w-10 shrink-0" />
        <div className="flex min-w-0 flex-col">
          <span className="font-serif text-[17px] font-semibold tracking-[-0.035em] text-[#343d34]">Resume Mountain</span>
        </div>
      </div>
      <div className="mx-px mb-5 flex shrink-0 items-center gap-2.5 rounded-xl border border-[#e8e6dc] bg-[#f0efe8] p-2.5">
        <div className="flex size-[31px] items-center justify-center rounded-[9px] border border-[#cddacb] bg-[#dce5d8] font-mono text-xs font-bold text-[#536e57]">N</div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-mono text-xs tracking-[0.12em] text-[#8b9086]">WORKSPACE</span>
          <span className="text-sm font-semibold text-[#42483f]">Northstar Studio</span>
        </div>
      </div>
      <div aria-label="Workspace navigation" className="sidebar-nav-scroll min-h-0 flex-1 overflow-y-auto overscroll-contain">
        <nav aria-label="Primary navigation" className="flex flex-col gap-1">
          {navigationItems.map(({ label, to, icon: Icon }) => <NavLink end key={to} onClick={onNavigate} to={to}
            className={({ isActive }) => cn("flex min-h-[42px] items-center gap-[11px] rounded-[9px] border border-transparent px-2.5 text-sm text-[#70766c] transition-colors hover:bg-[#efeee7] hover:text-[#424b41]", isActive && "border-[#dce6d8] bg-sage-pale font-semibold text-[#49674e]")}>
            <Icon aria-hidden="true" size={17} strokeWidth={1.8} /><span>{label}</span>
          </NavLink>)}
        </nav>
      </div>
      <div className="shrink-0 pt-4">
        <div className="flex items-center gap-3 rounded-xl border border-[#d5dfd2] bg-[#e9efe6] px-3.5 py-3">
          <span aria-hidden="true" className="size-2 shrink-0 rounded-full bg-[#718b6e]" />
          <span className="flex min-w-0 flex-col leading-[1.15]">
            <span className="text-[13px] font-medium text-[#70766c]">Manager</span>
            <span className="mt-0.5 text-[10px] font-normal text-[#92998f]">Workspace</span>
          </span>
        </div>
      </div>
    </aside>
  </>;
}
