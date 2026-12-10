import { Bell, Building2, KeyRound, UserRound } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent } from "@/components/ui/card";
import { MockDataNotice } from "@/components/shared/MockDataNotice";
import { PageHeader } from "@/components/shared/PageHeader";
import { SectionCard } from "@/components/shared/SectionCard";

const groups = [
  { title: "Profile", description: "Personal details for this local workspace placeholder.", icon: UserRound, rows: [["Name", "Tanmay Thakur"], ["Email", "Not connected"]] },
  { title: "Workspace", description: "Organization and workspace preferences.", icon: Building2, rows: [["Workspace", "Northstar Studio · sample"], ["Default time zone", "Not configured"]] },
  { title: "Integrations", description: "Provider connections are intentionally not configured in this phase.", icon: KeyRound, rows: [["Gmail", "Not connected"], ["Resume storage", "Local adapter planned"]] },
  { title: "Notifications & preferences", description: "Preferences will be configurable after account settings are implemented.", icon: Bell, rows: [["Email notifications", "Unavailable"], ["Reduced motion", "Follows device preference"]] },
];

export function SettingsPage() {
  return <>
    <PageHeader title="Settings" description="Manage profile, workspace, and integration preferences." />
    <MockDataNotice>This is a settings preview only. Profile editing, authentication, integration setup, security controls, and preference persistence are not implemented.</MockDataNotice>
    <div className="grid gap-4 xl:grid-cols-2">{groups.map(({ title, description, icon: Icon, rows }) => <SectionCard key={title} title={title} description={description}>
      <div className="divide-y divide-[#eeece5]">{rows.map(([label, value]) => <div className="flex flex-wrap items-center justify-between gap-3 py-4 first:pt-1 last:pb-0" key={label}><span className="inline-flex items-center gap-2 text-sm font-medium text-[#4f584c]"><Icon size={17} className="text-sage-deep" />{label}</span><Badge variant="outline" className="border-[#e5e3dc] bg-[#f5f4ee] text-xs text-[#747a70]">{value}</Badge></div>)}</div>
    </SectionCard>)}</div>
    <Card className="mt-4 gap-0 rounded-2xl border-line bg-[#fbfaf6] py-0"><CardContent className="p-5"><h2 className="mb-1 mt-0 text-base font-semibold text-[#41493e]">Security</h2><p className="m-0 text-sm leading-6 text-[#747a70]">Authentication and workspace access controls have not been implemented. This local UI does not store account or security settings.</p></CardContent></Card>
  </>;
}
