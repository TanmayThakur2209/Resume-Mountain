import type { LucideIcon } from "lucide-react";
import { SearchX } from "lucide-react";

type EmptyStateProps = { title: string; description: string; icon?: LucideIcon };

export function EmptyState({ title, description, icon: Icon = SearchX }: EmptyStateProps) {
  return <div className="flex flex-col items-center rounded-xl border border-dashed border-[#dcded4] bg-[#faf9f4] px-6 py-12 text-center">
    <span className="mb-4 flex size-12 items-center justify-center rounded-xl bg-sage-pale text-sage-deep"><Icon aria-hidden="true" size={22} /></span>
    <h3 className="mb-2 mt-0 text-lg font-semibold text-[#41493e]">{title}</h3>
    <p className="m-0 max-w-md text-sm leading-6 text-[#747a70]">{description}</p>
  </div>;
}
