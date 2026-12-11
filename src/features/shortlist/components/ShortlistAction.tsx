import { useEffect, useState } from "react";
import { BookmarkCheck, BookmarkPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { recruitmentApi } from "@/lib/api/recruitment";

export function ShortlistAction({ applicationId, initialShortlisted, onChange }: { applicationId: string; initialShortlisted?: boolean; onChange?: () => void }) {
  const [shortlisted, setShortlisted] = useState<boolean | undefined>(initialShortlisted);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    if (initialShortlisted !== undefined) { setShortlisted(initialShortlisted); return; }
    let current = true;
    void recruitmentApi.shortlistStatus(applicationId).then((state) => { if (current) setShortlisted(state.shortlisted); }).catch((reason: unknown) => { if (current) setError(reason instanceof Error ? reason.message : "Shortlist status could not be loaded."); });
    return () => { current = false; };
  }, [applicationId, initialShortlisted]);

  async function update() {
    setBusy(true); setError("");
    try {
      const result = shortlisted ? await recruitmentApi.removeFromShortlist(applicationId) : await recruitmentApi.addToShortlist(applicationId);
      setShortlisted(result.shortlisted); onChange?.();
    } catch (reason) { setError(reason instanceof Error ? reason.message : "The shortlist could not be updated."); }
    finally { setBusy(false); }
  }

  return <div className="flex flex-wrap items-center gap-2">
    {shortlisted !== undefined && <Button aria-pressed={shortlisted} disabled={busy} onClick={() => void update()} size="sm" variant={shortlisted ? "outline" : "default"}>
      {shortlisted ? <BookmarkCheck size={15} /> : <BookmarkPlus size={15} />}{shortlisted ? "Remove from shortlist" : "Add to shortlist"}
    </Button>}
    {error && <span className="text-xs text-red-800" role="alert">{error}</span>}
  </div>;
}
