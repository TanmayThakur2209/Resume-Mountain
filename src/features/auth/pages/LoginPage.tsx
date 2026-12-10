import { useEffect, useState, type FormEvent } from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { ArrowRight, LoaderCircle, ShieldCheck } from "lucide-react";
import { MountainMark } from "@/components/brand/MountainMark";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/app/auth/AuthProvider";

interface LoginLocationState {
  from?: { pathname?: string; search?: string; hash?: string };
}

function getReturnTarget(state: unknown): string {
  if (!state || typeof state !== "object" || !("from" in state)) return "/overview";
  const from = (state as LoginLocationState).from;
  const pathname = from?.pathname;
  if (!pathname?.startsWith("/") || pathname.startsWith("//") || pathname === "/login") return "/overview";
  return `${pathname}${from?.search ?? ""}${from?.hash ?? ""}`;
}

export function LoginPage() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<string>();
  const [submitting, setSubmitting] = useState(false);
  const { login, status } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();

  useEffect(() => {
    if (status === "authenticated") navigate(getReturnTarget(location.state), { replace: true });
  }, [status, location.state, navigate]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true);
    setFormError(undefined);
    try {
      await login(email, password);
      navigate(getReturnTarget(location.state), { replace: true });
    } catch (error) {
      setFormError(error instanceof Error ? error.message : "Sign in failed. Try again.");
    } finally {
      setSubmitting(false);
    }
  }

  if (status === "authenticated") {
    return <div className="flex min-h-dvh items-center justify-center bg-paper text-sm text-[#747a70]" role="status"><LoaderCircle className="mr-2 animate-spin" size={17} />Opening your workspace…</div>;
  }

  return (
    <main className="grid min-h-dvh bg-paper lg:grid-cols-[minmax(0,1fr)_minmax(440px,0.86fr)]">
      <section className="relative hidden flex-col justify-between overflow-hidden border-r border-line bg-[#f4f3eb] p-10 lg:flex xl:p-14">
        <div className="flex items-center gap-3"><MountainMark className="size-11" /><div><p className="m-0 text-base font-bold tracking-tight text-[#343d34]">resume mountain</p><p className="m-0 mt-1 text-xs text-[#858a80]">People, in perspective</p></div></div>
        <div className="relative z-10 max-w-xl pb-12"><p className="font-mono text-xs tracking-[0.16em] text-[#7c8d78]">A MORE HUMAN HIRING LOOP</p><h1 className="mt-5 font-serif text-5xl leading-[1.08] tracking-tight text-[#384337] xl:text-6xl">Find the right people beyond the resume.</h1><p className="mt-5 max-w-lg text-base leading-7 text-[#71786d]">Bring thoughtful, evidence-led recruitment into one calm workspace.</p></div>
        <div aria-hidden="true" className="pointer-events-none absolute -bottom-20 -right-16 size-[430px] rounded-full border border-dotted border-[#c7d1c2] xl:size-[540px]"><div className="absolute inset-10 rounded-full border border-dotted border-[#c7d1c2]" /><div className="absolute inset-24 rounded-full border border-dotted border-[#c7d1c2]" /><div className="absolute bottom-1/4 left-1/3 h-32 w-1/2 -rotate-12 rounded-t-full bg-[#dfe7da] opacity-75" /></div>
        <p className="relative z-10 m-0 font-mono text-[11px] tracking-wide text-[#969b91]">PRIVATE WORKSPACE · LOCAL DEVELOPMENT</p>
      </section>

      <section className="flex min-h-dvh items-center justify-center px-5 py-10 sm:px-9">
        <div className="w-full max-w-[430px]">
          <div className="mb-8 flex items-center gap-3 lg:hidden"><MountainMark className="size-10" /><div><p className="m-0 text-sm font-bold text-[#343d34]">resume mountain</p><p className="m-0 mt-1 text-xs text-[#858a80]">People, in perspective</p></div></div>
          <div className="rounded-[24px] border border-line bg-[#fbfaf6] p-6 shadow-[0_14px_50px_rgba(49,58,46,0.07)] sm:p-9">
            <div className="mb-7 flex size-11 items-center justify-center rounded-xl bg-sage-pale text-sage-deep"><ShieldCheck size={21} /></div>
            <p className="m-0 font-mono text-[11px] tracking-[0.15em] text-[#899184]">MANAGER WORKSPACE</p>
            <h2 className="mb-0 mt-2 text-2xl font-semibold tracking-tight text-[#384337]">Welcome back</h2>
            <p className="mb-0 mt-2 text-sm leading-6 text-[#747a70]">Sign in with the local development account configured by your workspace administrator.</p>
            <form className="mt-7 space-y-5" onSubmit={submit}>
              <div><label className="mb-2 block text-sm font-medium text-[#4d554a]" htmlFor="email">Email address</label><input autoComplete="username" className="h-12 w-full rounded-xl border border-[#dfdfd6] bg-white px-3.5 text-sm text-[#3f473d] outline-none transition focus:border-[#91a78f] focus:ring-4 focus:ring-[#dce6d8]/60" id="email" onChange={(event) => setEmail(event.target.value)} required type="email" value={email} /></div>
              <div><label className="mb-2 block text-sm font-medium text-[#4d554a]" htmlFor="password">Password</label><input autoComplete="current-password" className="h-12 w-full rounded-xl border border-[#dfdfd6] bg-white px-3.5 text-sm text-[#3f473d] outline-none transition focus:border-[#91a78f] focus:ring-4 focus:ring-[#dce6d8]/60" id="password" onChange={(event) => setPassword(event.target.value)} required type="password" value={password} /></div>
              {formError && <p className="m-0 text-sm text-red-700" role="alert">{formError}</p>}
              <Button className="h-12 w-full rounded-xl bg-[#566d57] text-sm hover:bg-[#465b47]" disabled={submitting} type="submit">{submitting ? <><LoaderCircle className="animate-spin" size={16} /> Signing in…</> : <>Sign in <ArrowRight size={16} /></>}</Button>
            </form>
            <div className="mt-6 rounded-xl border border-[#e6ddc9] bg-[#f5f0e5] px-3.5 py-3 text-xs leading-relaxed text-[#695f4d]">Local development authentication only. Credentials are read by the server from environment variables; they are not stored in this browser.</div>
          </div>
          <p className="mt-5 text-center font-mono text-[10px] tracking-[0.12em] text-[#9a9e94]">SECURE SESSION · HTTP-ONLY COOKIE</p>
        </div>
      </section>
    </main>
  );
}
