CREATE INDEX "evaluation_batch_items_error_idx" ON "evaluation_batch_items" USING btree ("organization_id","batch_id","status","last_error_code");CREATE OR REPLACE FUNCTION protect_evaluation_history() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE new_row jsonb; old_row jsonb;
BEGIN
  IF TG_OP <> 'DELETE' THEN new_row := to_jsonb(NEW); END IF;
  IF TG_OP <> 'INSERT' THEN old_row := to_jsonb(OLD); END IF;
  IF TG_TABLE_NAME IN ('evaluation_runs', 'evaluation_rubric_versions') THEN
    RAISE EXCEPTION 'immutable evaluation history cannot be changed' USING ERRCODE = '55000';
  END IF;
  IF TG_TABLE_NAME = 'evaluation_batches' AND TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'evaluation batches cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF TG_TABLE_NAME = 'evaluation_batches' AND (
    new_row->'organization_id' IS DISTINCT FROM old_row->'organization_id' OR new_row->'project_id' IS DISTINCT FROM old_row->'project_id' OR
    new_row->'requested_by_user_id' IS DISTINCT FROM old_row->'requested_by_user_id' OR new_row->'idempotency_key' IS DISTINCT FROM old_row->'idempotency_key' OR
    new_row->'request_hash' IS DISTINCT FROM old_row->'request_hash' OR new_row->'project_configuration_version' IS DISTINCT FROM old_row->'project_configuration_version' OR
    new_row->'project_configuration_snapshot' IS DISTINCT FROM old_row->'project_configuration_snapshot' OR new_row->'rubric_version' IS DISTINCT FROM old_row->'rubric_version' OR
    new_row->'rubric_snapshot' IS DISTINCT FROM old_row->'rubric_snapshot' OR new_row->'selected_count' IS DISTINCT FROM old_row->'selected_count' OR
    new_row->'model_id' IS DISTINCT FROM old_row->'model_id' OR new_row->'prompt_version' IS DISTINCT FROM old_row->'prompt_version' OR new_row->'scoring_version' IS DISTINCT FROM old_row->'scoring_version'
  ) THEN RAISE EXCEPTION 'evaluation batch snapshots are immutable' USING ERRCODE = '55000'; END IF;
  IF TG_TABLE_NAME = 'evaluation_batch_items' AND TG_OP = 'DELETE' THEN
    RAISE EXCEPTION 'evaluation batch items cannot be deleted' USING ERRCODE = '55000';
  END IF;
  IF TG_TABLE_NAME = 'evaluation_batch_items' AND (
    new_row->'organization_id' IS DISTINCT FROM old_row->'organization_id' OR new_row->'project_id' IS DISTINCT FROM old_row->'project_id' OR
    new_row->'batch_id' IS DISTINCT FROM old_row->'batch_id' OR new_row->'application_id' IS DISTINCT FROM old_row->'application_id' OR
    new_row->'profile_snapshot_id' IS DISTINCT FROM old_row->'profile_snapshot_id' OR new_row->'profile_version' IS DISTINCT FROM old_row->'profile_version'
  ) THEN RAISE EXCEPTION 'evaluation batch input snapshots are immutable' USING ERRCODE = '55000'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
