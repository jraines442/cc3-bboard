CREATE TABLE IF NOT EXISTS vendors (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS solicitations (
    id TEXT PRIMARY KEY,
    title TEXT NOT NULL,
    scope TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT 'active',
    estimated_budget NUMERIC(14, 2),
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS solicitation_commodity_codes (
    solicitation_id TEXT NOT NULL REFERENCES solicitations(id) ON DELETE CASCADE,
    commodity_code TEXT NOT NULL,
    PRIMARY KEY (solicitation_id, commodity_code)
);

CREATE TABLE IF NOT EXISTS vendor_commodity_codes (
    vendor_id TEXT NOT NULL REFERENCES vendors(id) ON DELETE CASCADE,
    commodity_code TEXT NOT NULL,
    PRIMARY KEY (vendor_id, commodity_code)
);

CREATE TABLE IF NOT EXISTS vendor_alert_preferences (
    vendor_id TEXT PRIMARY KEY REFERENCES vendors(id) ON DELETE CASCADE,
    include_keywords TEXT[] NOT NULL DEFAULT '{}',
    exclude_keywords TEXT[] NOT NULL DEFAULT '{}',
    min_budget NUMERIC(14, 2),
    max_budget NUMERIC(14, 2),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (min_budget IS NULL OR min_budget >= 0),
    CHECK (max_budget IS NULL OR max_budget >= 0),
    CHECK (min_budget IS NULL OR max_budget IS NULL OR min_budget <= max_budget)
);

CREATE TABLE IF NOT EXISTS solicitation_documents (
    id BIGSERIAL PRIMARY KEY,
    solicitation_id TEXT NOT NULL REFERENCES solicitations(id) ON DELETE CASCADE,
    original_filename TEXT NOT NULL,
    storage_path TEXT NOT NULL,
    extracted_text TEXT NOT NULL DEFAULT '',
    extraction_status TEXT NOT NULL DEFAULT 'queued',
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE solicitation_documents
    ADD COLUMN IF NOT EXISTS search_vector tsvector
    GENERATED ALWAYS AS (to_tsvector('english', coalesce(extracted_text, ''))) STORED;

CREATE INDEX IF NOT EXISTS solicitation_documents_search_gin
    ON solicitation_documents USING GIN (search_vector);

CREATE INDEX IF NOT EXISTS solicitations_active_idx
    ON solicitations(status, created_at DESC);
