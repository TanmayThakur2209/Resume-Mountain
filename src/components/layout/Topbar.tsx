import { Bell, LogOut, Menu } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Breadcrumbs } from "@/components/shared/Breadcrumbs";
import { useAuth } from "@/app/auth/AuthProvider";
import { useState } from "react";

type TopbarProps = { mobileOpen: boolean; onMenuClick: () => void };

export function Topbar({ mobileOpen, onMenuClick }: TopbarProps) {
  const { identity, logout, error } = useAuth();
  const [signingOut, setSigningOut] = useState(false);
  const displayName = identity?.displayName.replace(/^local\s+/i, "") ?? "Admin";
  const initials = displayName.split(/\s+/).map((part) => part[0]).slice(0, 2).join("").toUpperCase();

  async function signOut() {
    setSigningOut(true);
    try { await logout(); } catch { /* The auth state reports failure and remains signed in. */ }
    finally { setSigningOut(false); }
  }

  return <header className="sticky top-0 z-20 flex h-[72px] items-center justify-between border-b border-line bg-paper/90 px-[42px] backdrop-blur-xl max-[1120px]:px-7 max-[680px]:h-[61px] max-[680px]:px-4">
    <div className="flex items-center gap-4 max-[680px]:gap-2">
      <Button aria-controls="main-sidebar" aria-expanded={mobileOpen} aria-label="Open navigation menu" className="hidden max-[680px]:inline-flex max-[680px]:size-[34px]" onClick={onMenuClick} size="icon" variant="ghost"><Menu aria-hidden="true" size={19} /></Button>
      <Breadcrumbs />
    </div>
    <div className="flex items-center gap-3 max-[680px]:gap-1">
      <Button aria-label="Notifications are not connected in this foundation" className="text-[#62695e]" disabled size="icon" variant="ghost"><Bell aria-hidden="true" size={19} /></Button>
      <div className="mx-1 h-7 w-px bg-[#e1dfd5] max-[680px]:hidden" />
      <div aria-label={`Signed in as ${displayName}`} className="flex items-center gap-2"><span aria-hidden="true" className="flex size-9 items-center justify-center rounded-full border border-[#ddc9b1] bg-[#e7d8c5] font-mono text-xs font-semibold text-[#6e5743]">{initials}</span><span className="max-w-36 text-sm font-medium text-[#535a50] max-[680px]:hidden">{displayName}</span><Button aria-label="Sign out" disabled={signingOut} onClick={() => void signOut()} size="icon" title="Sign out" variant="ghost"><LogOut size={17} /></Button></div>
    </div>
    {error && <div className="absolute right-4 top-[calc(100%+8px)] z-30 max-w-sm rounded-lg border border-red-200 bg-white px-3 py-2 text-xs text-red-700 shadow-md" role="alert">{error}</div>}
  </header>;
}
