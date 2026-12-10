import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/shared/EmptyState";
import { PageHeader } from "@/components/shared/PageHeader";

export function NotFoundPage() {
  return <>
    <PageHeader title="Page not found" description="This route is not part of the Resume Mountain workspace." eyebrow="404 · NOT FOUND" />
    <EmptyState title="We couldn't find that page" description="Check the address or return to the overview." />
    <div className="mt-5 flex justify-center"><Button asChild><Link to="/overview">Return to overview</Link></Button></div>
  </>;
}
