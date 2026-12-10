import { useEffect, useState } from "react";
import { NavLink } from "react-router-dom";
import { ChevronDown } from "lucide-react";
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
      className={cn("fixed inset-y-0 left-0 z-30 flex h-dvh w-[var(--sidebar-width)] flex-col overflow-y-auto border-r border-line bg-[#f8f7f1] bg-[radial-gradient(#d9ded3_0.7px,transparent_0.7px)] bg-[position:right_top] bg-[size:7px_7px] px-4 pb-[18px] pt-[26px] transition-transform duration-200 max-[1120px]:[--sidebar-width:222px] max-[680px]:[--sidebar-width:244px] max-[680px]:-translate-x-[102%] max-[680px]:shadow-[14px_0_36px_rgba(42,49,40,0.12)]", mobileOpen && "max-[680px]:translate-x-0")}>
      <div className="relative z-[1] flex items-center gap-[11px] bg-[#f8f7f1] px-2 pb-[26px]">
        <MountainMark className="h-10 w-10 shrink-0" />
        <div className="flex min-w-0 flex-col">
          <span className="text-sm font-bold tracking-[-0.045em] text-[#343d34]">resume mountain</span>
          <span className="mt-[5px] text-[13px] tracking-[0.025em] text-[#8b9086]">People, in perspective</span>
        </div>
      </div>
      <div className="mb-[26px] mx-px flex items-center gap-2.5 rounded-xl border border-[#e8e6dc] bg-[#f0efe8] p-2.5">
        <div className="flex size-[31px] items-center justify-center rounded-[9px] border border-[#cddacb] bg-[#dce5d8] font-mono text-xs font-bold text-[#536e57]">N</div>
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <span className="font-mono text-xs tracking-[0.12em] text-[#8b9086]">WORKSPACE</span>
          <span className="text-sm font-semibold text-[#42483f]">Northstar Studio</span>
        </div>
        <ChevronDown aria-hidden="true" className="size-4 text-[#899085]" />
      </div>
      <div className="mb-[9px] mx-2 font-mono text-xs tracking-[0.13em] text-[#9a9e94]">WORKSPACE</div>
      <nav aria-label="Primary navigation" className="flex flex-col gap-1">
        {navigationItems.map(({ label, to, icon: Icon }) => <NavLink end={to === "/"} key={to} onClick={onNavigate} to={to}
          className={({ isActive }) => cn("flex min-h-[42px] items-center gap-[11px] rounded-[9px] border border-transparent px-2.5 text-sm text-[#70766c] transition-colors hover:bg-[#efeee7] hover:text-[#424b41]", isActive && "border-[#dce6d8] bg-sage-pale font-semibold text-[#49674e]")}>
          <Icon aria-hidden="true" size={17} strokeWidth={1.8} /><span>{label}</span>{label === "AI Evaluation" && <span className="ml-auto flex size-[19px] items-center justify-center rounded-full bg-[#d7e2d3] font-mono text-xs text-[#4f6b53]">2</span>}
        </NavLink>)}
      </nav>
      <div className="mt-auto">
        <div className="mb-[15px] mx-0.5 rounded-xl border border-[#e9e8df] bg-white/50 px-[13px] pb-3 pt-3.5">
          <span className="font-mono text-xs tracking-[0.09em] text-[#969b91]">A MORE HUMAN HIRING LOOP</span>
          <p className="my-2 mb-[11px] font-serif text-[15px] leading-[1.35] text-[#586253]">Find the right people beyond the resume.</p>
          <div aria-hidden="true" className="mb-[9px] h-0.5 bg-[radial-gradient(#bbc8b6_1px,transparent_1px)] bg-[length:6px_2px] bg-repeat-x" />
          <span className="font-mono text-sm text-[#a1a599]">BUILT FOR GOOD JUDGMENT</span>
        </div>
        <div className="flex items-center gap-[7px] border-t border-[#e6e5dc] px-[7px] pt-3.5 text-[13px] text-[#8b9086]">
          <span className="size-1.5 rounded-full bg-[#7d9b7f]" />Local workspace<span className="ml-auto rounded bg-[#e9e8df] px-[5px] py-0.5 font-mono text-xs text-[#767d71]">DEV</span>
        </div>
      </div>
    </aside>
  </>;
}
