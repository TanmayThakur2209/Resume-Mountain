ALTER TABLE "application_documents" ADD CONSTRAINT "application_documents_org_application_id_uq" UNIQUE("organization_id","application_id","id");
--> statement-breakpoint
ALTER TABLE "application_profile_snapshot_documents" ADD CONSTRAINT "profile_snapshot_documents_document_fk" FOREIGN KEY ("organization_id","application_id","document_id") REFERENCES "public"."application_documents"("organization_id","application_id","id") ON DELETE restrict ON UPDATE restrict;
