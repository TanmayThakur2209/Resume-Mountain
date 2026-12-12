import { useCallback, useState } from "react";
import { Outlet } from "react-router-dom";
import { Sidebar } from "@/components/layout/Sidebar";
import { Topbar } from "@/components/layout/Topbar";
import { CursorFollower } from "@/components/shared/CursorFollower";

export function AppShell() {
  const [mobileOpen, setMobileOpen] = useState(false);
  const closeMobileMenu = useCallback(() => setMobileOpen(false), []);

  return (
    <div className="min-h-screen">
      <CursorFollower />
      <Sidebar mobileOpen={mobileOpen} onNavigate={closeMobileMenu} />
      <div className="ml-[var(--sidebar-width)] min-h-screen max-[1120px]:ml-[222px] max-[680px]:ml-0 max-[680px]:w-auto">
        <Topbar mobileOpen={mobileOpen} onMenuClick={() => setMobileOpen((open) => !open)} />
        <main id="main-content" className="mx-auto min-w-0 max-w-[1510px] px-[42px] pb-[25px] pt-[34px] max-[1120px]:px-7 max-[680px]:mr-[17px] max-[680px]:px-[17px] max-[680px]:pb-[22px] max-[680px]:pt-[25px]">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
