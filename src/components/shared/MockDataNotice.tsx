import { Info } from "lucide-react";
import type { ReactNode } from "react";

type MockDataNoticeProps = { children: ReactNode };

export function MockDataNotice({ children }: MockDataNoticeProps) {
  return <div role="note" className="mb-6 flex items-start gap-3 rounded-xl border border-[#e8ddc9] bg-[#f4efe4] p-4 text-sm leading-6 text-[#75664c]">
    <Info aria-hidden="true" className="mt-0.5 shrink-0" size={18} />
    <p className="m-0">{children}</p>
  </div>;
}
