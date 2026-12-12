import { useEffect, useState } from "react";
import { motion, useReducedMotion } from "framer-motion";
import { ArrowRight, BriefcaseBusiness, ClipboardList, FileText, Users } from "lucide-react";
import { Link } from "react-router-dom";
import { useAuth } from "@/app/auth/AuthProvider";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { StatusBadge } from "@/components/shared/StatusBadge";
import { recruitmentApi, type DashboardSummary } from "@/lib/api/recruitment";

const metrics = [
  { key: "activeProjects", label: "Active projects", icon: BriefcaseBusiness },
  { key: "totalApplications", label: "Total applications", icon: Users },
  { key: "awaitingReview", label: "Awaiting manager review", icon: ClipboardList },
  { key: "shortlisted", label: "Shortlisted by managers", icon: FileText },
] as const;

export function DashboardPage() {
  const { identity } = useAuth(); const reduceMotion = useReducedMotion(); const [summary, setSummary] = useState<DashboardSummary>(); const [error, setError] = useState("");
  useEffect(() => { recruitmentApi.dashboardSummary().then(setSummary).catch(e => setError(e instanceof Error ? e.message : "Could not load your workspace.")); }, []);
  const date = new Intl.DateTimeFormat(undefined, { weekday: "long", month: "long", day: "numeric", year: "numeric" }).format(new Date());
  const firstName = identity?.displayName.replace(/^local\s+/i, "").split(" ")[0] || "there";
  return <motion.div animate={{ opacity: 1, y: 0 }} initial={reduceMotion ? false : { opacity: 0, y: 8 }} transition={{ duration: 0.3 }}>
    <div className="mb-6 flex flex-wrap items-end justify-between gap-4"><div><p className="m-0 font-mono text-xs tracking-[0.12em] text-[#7e887a]">{date.toUpperCase()}</p><h1 className="mb-1 mt-2 text-3xl font-medium tracking-tight text-ink sm:text-4xl">Good morning, {firstName}<span className="text-[#829a7f">.</span></h1><p className="m-0 text-base text-[#747a70]">A current view of your hiring workspace.</p></div><Button asChild variant="outline"><Link to="/projects">Manage projects <ArrowRight size={16} /></Link></Button></div>
    {error && <p role="alert" className="mb-4 rounded-xl bg-red-50 p-3 text-sm text-red-800">{error}</p>}
    <section aria-label="Workspace overview metrics" className="grid grid-cols-2 gap-4 xl:grid-cols-4">{metrics.map(({ key, label, icon: Icon }, index) => <motion.div key={key} initial={reduceMotion ? false : { opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: index * 0.04 }}><Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardContent className="p-5"><div className="flex items-center justify-between"><span className="text-sm font-medium text-[#62695e]">{label}</span><span className="flex size-9 items-center justify-center rounded-lg bg-[#edf0e8] text-[#718670]"><Icon size={18} /></span></div><p className="mb-0 mt-3 text-3xl font-medium tracking-tight text-[#363e35]">{summary?.[key] ?? "—"}</p></CardContent></Card></motion.div>)}</section>
    <section className="my-5 flex items-start gap-3 rounded-xl border border-[#dce5d8] bg-[#e9eee5] p-4"><span className="mt-0.5 size-2 shrink-0 rounded-full bg-[#718b6e]" /><div><h2 className="m-0 text-sm font-semibold text-[#475846]">Manager-led recruitment</h2><p className="mb-0 mt-1 text-sm leading-6 text-[#707a6c]">Evaluation starts only when a manager runs a batch. Findings are tied to application evidence; managers control shortlisting, decisions, and communication.</p></div></section>
    <div className="grid gap-4 xl:grid-cols-2"><Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardHeader className="flex flex-row items-center justify-between"><div><p className="m-0 font-mono text-xs tracking-widest text-[#858b80]">YOUR PIPELINE</p><CardTitle className="mt-1 text-lg">Recent projects</CardTitle></div><Button asChild variant="ghost"><Link to="/projects">All projects <ArrowRight size={16} /></Link></Button></CardHeader><CardContent className="space-y-3">{summary?.recentProjects.length ? summary.recentProjects.map(project => <Link key={project.id} to={`/projects/${project.id}`} className="flex items-center justify-between gap-4 border-t border-line py-3 first:border-0"><span><strong className="block text-sm">{project.name}</strong><span className="text-xs text-muted-foreground">{project.mode} recruitment · {project.applicationCount} applications</span></span><StatusBadge status={project.status.replaceAll("_", " ")} /></Link>) : <p className="m-0 py-3 text-sm text-muted-foreground">{summary ? "No projects yet. Create a project to get started." : "Loading projects…"}</p>}</CardContent></Card>
      <Card className="rounded-2xl border-line bg-[#fbfaf6]"><CardHeader className="flex flex-row items-center justify-between"><div><p className="m-0 font-mono text-xs tracking-widest text-[#858b80]">THE LATEST</p><CardTitle className="mt-1 text-lg">Recent applications</CardTitle></div><Button asChild variant="ghost"><Link to="/applications">All applications <ArrowRight size={16} /></Link></Button></CardHeader><CardContent className="space-y-3">{summary?.recentApplications.length ? summary.recentApplications.map(application => <Link key={application.id} to={`/applications/${application.id}`} className="flex items-center justify-between gap-3 border-t border-line py-3 first:border-0"><span className="min-w-0"><strong className="block truncate text-sm">{application.candidateName || "Candidate name not provided"}</strong><span className="text-xs text-muted-foreground">{application.projectName} · {new Date(application.appliedAt).toLocaleDateString()}</span></span><StatusBadge status={application.status.replaceAll("_", " ")} /></Link>) : <p className="m-0 py-3 text-sm text-muted-foreground">{summary ? "New applications will appear here." : "Loading applications…"}</p>}</CardContent></Card></div>
    <footer className="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-4 font-mono text-xs tracking-wide text-[#858b80]"><span>RESUME MOUNTAIN · FIND THE RIGHT PEOPLE BEYOND THE RESUME</span><Link className="inline-flex items-center gap-1 font-sans tracking-normal text-[#71816d]" to="/fairness">Fairness & audit principles <ArrowRight size={14} /></Link></footer>
  </motion.div>;
}
