import { useCallback, useState, type FormEvent } from "react";
import { openInteractions } from "eve/events";
import { useEveAgent } from "eve/react";
import { Bot, LoaderCircle, RotateCcw, Send } from "lucide-react";

const SESSION_KEY = "resume-mountain:eve-session";

function readSavedSession(): { sessionId: string } | undefined {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(SESSION_KEY) ?? "null");
    if (typeof value === "object" && value !== null && "sessionId" in value && typeof value.sessionId === "string") {
      return { sessionId: value.sessionId };
    }
  } catch {
    try { sessionStorage.removeItem(SESSION_KEY); } catch { /* Session storage is optional. */ }
  }
  return undefined;
}

const savedSession = readSavedSession();

export function EveAgentPanel() {
  const [draft, setDraft] = useState("");
  const [answerText, setAnswerText] = useState("");
  const [localError, setLocalError] = useState<string>();
  const persistSession = useCallback((session: { sessionId: string } | undefined) => {
    try {
      if (session) sessionStorage.setItem(SESSION_KEY, JSON.stringify({ sessionId: session.sessionId }));
      else sessionStorage.removeItem(SESSION_KEY);
    } catch {
      setLocalError("This browser could not save the session cursor. The current conversation remains available until you leave this page.");
    }
  }, []);

  const agent = useEveAgent({
    ...(savedSession ? { initialSession: { sessionId: savedSession.sessionId, streamIndex: 0 }, resume: true } : {}),
    onSessionChange: persistSession,
  });
  const pendingInteractions = openInteractions(agent.view).filter(
    (item) => item.request.kind !== "sign-in" && item.answer === undefined,
  );
  const busy = agent.status === "busy" || agent.status === "resuming";

  async function sendMessage(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const message = draft.trim();
    if (!message || busy) return;
    setDraft("");
    setLocalError(undefined);
    try {
      await agent.send(message);
    } catch {
      setDraft(message);
      setLocalError("The message could not be sent. Check the local Eve service and try again.");
    }
  }

  async function answerInteraction(answer: { interactionId: string; optionId?: string; text?: string }) {
    setLocalError(undefined);
    try {
      await agent.respond([answer]);
      setAnswerText("");
    } catch {
      setLocalError("The response could not be submitted. Check the local Eve service and try again.");
    }
  }

  function startNewSession() {
    agent.newSession();
    setDraft("");
    setLocalError(undefined);
    try { sessionStorage.removeItem(SESSION_KEY); } catch {
      setLocalError("This browser could not clear the saved session cursor.");
    }
  }

  return (
    <section aria-labelledby="eve-agent-title" className="mb-7 rounded-2xl border border-line bg-[#fbfaf6] p-5 shadow-sm sm:p-6">
      <div className="mb-4 flex items-start justify-between gap-3">
        <div className="flex gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-xl bg-sage-pale text-sage-deep"><Bot size={20} /></span>
          <div>
            <h2 className="m-0 text-lg font-semibold text-[#3d453b]" id="eve-agent-title">Recruitment agent connection</h2>
            <p className="mb-0 mt-1 text-sm text-[#747a70]">Live Eve session for development. This does not evaluate, reject, shortlist, or contact candidates.</p>
          </div>
        </div>
        <button aria-label="Start a new agent conversation" className="inline-flex min-h-9 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-xs font-medium text-[#586253] hover:bg-[#f1f0e9] disabled:opacity-50" disabled={busy} onClick={startNewSession} type="button">
          <RotateCcw size={14} /> New chat
        </button>
      </div>

      <p className="mb-4 rounded-lg border border-[#e6ddc9] bg-[#f5f0e5] px-3 py-2 text-xs leading-relaxed text-[#695f4d]">
        Local development only. Do not enter candidate personal data; this browser session is not connected to application authentication or recruitment records.
      </p>

      <div aria-live="polite" aria-relevant="additions text" className="mb-4 max-h-72 min-h-20 space-y-3 overflow-y-auto rounded-xl border border-line/70 bg-white/60 p-3">
        {agent.messages.length === 0 && !busy && <p className="m-0 py-3 text-center text-sm text-[#858a80]">Send a message to verify the local Eve connection.</p>}
        {agent.messages.map((message, messageIndex) => (
          <div className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`} key={message.id ?? `message-${messageIndex}`}>
            <div className={`max-w-[88%] rounded-xl px-3 py-2 text-sm leading-relaxed ${message.role === "user" ? "bg-sage-deep text-white" : "bg-[#f0efe9] text-[#41493e]"}`}>
              {message.parts.map((part, partIndex) => part.type === "text"
                ? <p className="m-0 whitespace-pre-wrap" key={part.id ?? `part-${partIndex}`}>{part.text}</p>
                : part.type === "interaction" && part.request.kind === "sign-in"
                  ? <p className="m-0 text-xs" key={`sign-in-${message.id ?? messageIndex}-${partIndex}`}>This Eve connection requires sign-in, which is not configured for this local app integration.</p>
                  : null)}
            </div>
          </div>
        ))}
        {busy && <p className="m-0 flex items-center gap-2 px-2 py-1 text-xs text-[#747a70]" role="status"><LoaderCircle className="animate-spin" size={14} />{agent.status === "resuming" ? "Resuming Eve session…" : "Eve is responding…"}</p>}
      </div>

      {pendingInteractions.map(({ interactionId, request }) => (
        <fieldset className="mb-3 rounded-xl border border-[#d8c59e] bg-[#f7f2e8] p-4" disabled={agent.status === "resuming"} key={interactionId}>
          <legend className="px-1 text-xs font-semibold uppercase tracking-wide text-[#766746]">{request.kind === "approval" ? "Approval required" : "Question"}</legend>
          <p className="mt-1 text-sm text-[#514b3e]">{request.prompt}</p>
          {request.options?.map((option) => (
            <button className="mr-2 mt-1 min-h-9 rounded-lg border border-[#d8c59e] bg-white px-3 text-xs font-medium text-[#514b3e] hover:bg-[#f4eedf]" key={option.id} onClick={() => void answerInteraction({ interactionId, optionId: option.id })} type="button">{option.label}</button>
          ))}
          {!request.options?.length && <form className="flex gap-2" onSubmit={(event) => { event.preventDefault(); if (answerText.trim()) void answerInteraction({ interactionId, text: answerText.trim() }); }}><input aria-label="Answer agent question" className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2 text-sm" onChange={(event) => setAnswerText(event.target.value)} value={answerText} /><button className="rounded-lg bg-sage-deep px-3 text-xs font-medium text-white disabled:opacity-50" disabled={!answerText.trim()} type="submit">Submit answer</button></form>}
        </fieldset>
      ))}

      {(localError || agent.error) && <p className="mb-3 text-sm text-red-700" role="alert">{localError ?? agent.error?.message}</p>}
      <form className="flex gap-2" onSubmit={sendMessage}>
        <label className="sr-only" htmlFor="eve-message">Message the recruitment agent</label>
        <input autoComplete="off" className="min-w-0 flex-1 rounded-xl border border-line bg-white px-4 py-3 text-sm text-[#41493e] outline-none placeholder:text-[#9a9d94] focus:border-sage" disabled={busy} id="eve-message" onChange={(event) => setDraft(event.target.value)} placeholder="Write a message…" value={draft} />
        <button aria-label="Send message" className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-sage-deep px-4 text-sm font-medium text-white hover:bg-[#4d624e] disabled:cursor-not-allowed disabled:opacity-50" disabled={busy || !draft.trim()} type="submit"><Send size={15} /><span className="hidden sm:inline">Send</span></button>
      </form>
    </section>
  );
}
