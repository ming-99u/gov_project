-- Five-source ingestion metadata. Safe to run more than once.
ALTER TABLE programs ADD COLUMN IF NOT EXISTS source_id          TEXT;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS summary            TEXT;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS provider_name      TEXT;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS managing_agency    TEXT;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS contact             TEXT;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS benefit_type        TEXT;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS eligibility_text    TEXT;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS application_start   DATE;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS application_end     DATE;
ALTER TABLE programs ADD COLUMN IF NOT EXISTS source_updated_at   DATE;

CREATE UNIQUE INDEX IF NOT EXISTS idx_programs_source_identity
  ON programs(source, source_id);
