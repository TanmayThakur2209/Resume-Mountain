import type { ReactNode } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type SectionCardProps = { title: string; description?: string; action?: ReactNode; children: ReactNode; className?: string };

export function SectionCard({ title, description, action, children, className }: SectionCardProps) {
  return <Card className={`min-w-0 gap-0 rounded-2xl border-line bg-[#fbfaf6] py-0 shadow-sm ${className ?? ""}`}>
    <CardHeader className="flex grid-cols-1 items-start justify-between gap-3 px-5 pb-4 pt-5 sm:flex-row sm:items-center">
      <div><CardTitle className="text-lg font-semibold text-[#3d453b]">{title}</CardTitle>{description && <p className="mb-0 mt-1 text-sm leading-6 text-[#747a70]">{description}</p>}</div>{action}
    </CardHeader>
    <CardContent className="px-5 pb-5">{children}</CardContent>
  </Card>;
}
