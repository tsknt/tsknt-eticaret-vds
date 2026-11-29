-- Idempotent PostgREST schema cache reload.
-- Run after adding columns/tables so the REST API exposes them immediately.
DO $$
BEGIN
  PERFORM pg_notify('pgrst', 'reload schema');
END
$$;
