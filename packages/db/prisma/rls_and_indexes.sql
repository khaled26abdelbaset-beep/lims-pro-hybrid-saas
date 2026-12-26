-- Enable PostgreSQL trigram extension for sub-20ms Arabic/English fuzzy search & typo tolerance
CREATE EXTENSION IF NOT EXISTS pg_trgm;

-- Trigram GIN indexes for instant bilingual catalog, abbreviation, and clinical archive search
CREATE INDEX IF NOT EXISTS idx_test_aliases_norm_trgm
  ON test_aliases USING gin (alias_normalized gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_test_definitions_name_trgm
  ON test_definitions USING gin (name_normalized gin_trgm_ops);

CREATE INDEX IF NOT EXISTS idx_patients_name_trgm
  ON patients USING gin (full_name_normalized gin_trgm_ops);

-- Multi-Tenant Row-Level Security (RLS) policy helper for Cloud SaaS isolation
-- Applications set: SET LOCAL app.current_tenant_id = '<tenant_uuid>';
ALTER TABLE patients ENABLE ROW LEVEL SECURITY;
ALTER TABLE visits ENABLE ROW LEVEL SECURITY;
ALTER TABLE visit_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE result_values ENABLE ROW LEVEL SECURITY;

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'tenant_isolation_patients') THEN
    CREATE POLICY tenant_isolation_patients ON patients
      USING (current_setting('app.current_tenant_id', true) IS NULL
             OR current_setting('app.current_tenant_id', true) = ''
             OR tenant_id = current_setting('app.current_tenant_id', true));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'tenant_isolation_visits') THEN
    CREATE POLICY tenant_isolation_visits ON visits
      USING (current_setting('app.current_tenant_id', true) IS NULL
             OR current_setting('app.current_tenant_id', true) = ''
             OR tenant_id = current_setting('app.current_tenant_id', true));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'tenant_isolation_orders') THEN
    CREATE POLICY tenant_isolation_orders ON visit_orders
      USING (current_setting('app.current_tenant_id', true) IS NULL
             OR current_setting('app.current_tenant_id', true) = ''
             OR tenant_id = current_setting('app.current_tenant_id', true));
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_policies WHERE policyname = 'tenant_isolation_results') THEN
    CREATE POLICY tenant_isolation_results ON result_values
      USING (current_setting('app.current_tenant_id', true) IS NULL
             OR current_setting('app.current_tenant_id', true) = ''
             OR tenant_id = current_setting('app.current_tenant_id', true));
  END IF;
END $$;
