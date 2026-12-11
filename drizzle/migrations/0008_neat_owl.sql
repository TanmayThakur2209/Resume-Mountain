DROP TRIGGER "document_processing_pages_immutable_trg" ON "document_processing_pages";--> statement-breakpoint
CREATE TRIGGER "document_processing_pages_immutable_trg" BEFORE UPDATE ON "document_processing_pages" FOR EACH ROW EXECUTE FUNCTION "reject_historical_record_update"();
