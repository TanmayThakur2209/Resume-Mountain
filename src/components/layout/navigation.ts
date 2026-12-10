import {
  Activity, Archive, ClipboardList, FileSearch, FolderKanban,
  MessageSquareText, Scale, Settings2, Star, type LucideIcon,
} from "lucide-react";

export type NavigationItem = { label: string; to: string; icon: LucideIcon };

export const navigationItems: NavigationItem[] = [
  { label: "Overview", to: "/overview", icon: Activity },
  { label: "Recruitment Projects", to: "/projects", icon: FolderKanban },
  { label: "Applications", to: "/applications", icon: ClipboardList },
  { label: "AI Evaluation", to: "/evaluations", icon: FileSearch },
  { label: "Shortlist", to: "/shortlist", icon: Star },
  { label: "Interviews", to: "/interviews", icon: Archive },
  { label: "Communications", to: "/communications", icon: MessageSquareText },
  { label: "Fairness & Audit", to: "/fairness", icon: Scale },
  { label: "Settings", to: "/settings", icon: Settings2 },
];
