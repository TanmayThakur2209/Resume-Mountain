import { ArrowLeft, Compass } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";

type FoundationPageProps = { title: string };

export function FoundationPage({ title }: FoundationPageProps) {
  return <section className="min-h-[calc(100vh-135px)]">
    <div className="mt-[9px] flex items-center gap-[7px] font-mono text-xs tracking-[0.1em] text-[#979d91]"><span className="size-[5px] rounded-full bg-[#92a88e]" />WORKSPACE</div>
    <h1 className="my-[9px] mb-[7px] text-[clamp(26px,2.5vw,34px)] font-medium leading-[1.15] tracking-[-0.055em] text-ink">{title}<span className="text-[#829a7f]">.</span></h1>
    <p className="m-0 text-xs text-[#878d82]">This section is part of the Resume Mountain foundation.</p>
    <div className="mt-[30px] flex max-w-[520px] flex-col items-center rounded-[15px] border border-line bg-[#fbfaf6] px-7 py-10 text-center">
      <div className="flex size-[46px] items-center justify-center rounded-[13px] bg-sage-pale text-[#668066]"><Compass aria-hidden="true" size={21} /></div>
      <h2 className="my-[17px] mb-1.5 font-serif text-[22px] font-normal tracking-[-0.02em] text-[#40483e]">Room to build with care</h2>
      <p className="mx-auto mb-[17px] mt-0 max-w-[350px] text-sm leading-[1.7] text-[#858b81]">Recruitment workflows will be added in a later phase. This page does not contain simulated candidate or AI activity.</p>
      <Button asChild className="text-[13px] text-[#64775f]" variant="outline"><Link to="/"><ArrowLeft aria-hidden="true" size={15} />Back to overview</Link></Button>
    </div>
  </section>;
}
