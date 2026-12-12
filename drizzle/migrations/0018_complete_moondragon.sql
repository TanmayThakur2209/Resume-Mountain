ALTER TABLE "evaluation_batch_items" ADD COLUMN "answer_snapshot" jsonb DEFAULT '[]'::jsonb NOT NULL;CREATE OR REPLACE FUNCTION protect_evaluation_answer_snapshot() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NEW.answer_snapshot IS DISTINCT FROM OLD.answer_snapshot THEN
    RAISE EXCEPTION 'evaluation answer snapshots are immutable' USING ERRCODE = '55000';
  END IF;
  RETURN NEW;
END $$;

CREATE TRIGGER evaluation_batch_items_answer_snapshot_immutable
BEFORE UPDATE ON evaluation_batch_items
FOR EACH ROW EXECUTE FUNCTION protect_evaluation_answer_snapshot();
