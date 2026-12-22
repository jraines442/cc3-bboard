INSERT INTO vendors (id, name)
VALUES ('demo-vendor', 'Demo Office Supply Co.')
ON CONFLICT (id) DO NOTHING;

INSERT INTO vendor_alert_preferences (vendor_id)
VALUES ('demo-vendor')
ON CONFLICT (vendor_id) DO NOTHING;

INSERT INTO vendor_commodity_codes (vendor_id, commodity_code)
VALUES ('demo-vendor', '60000')
ON CONFLICT DO NOTHING;

INSERT INTO solicitations (id, title, scope, status, estimated_budget)
VALUES
    ('active-copy-service', 'Office Copier Service and Supplies',
     'Service and maintenance for the city copier fleet, including replacement toner cartridges.',
     'active', 42000.00),
    ('active-roof-repair', 'Public Works Roof Repairs',
     'Repair and waterproofing work on public works facilities.',
     'active', 180000.00)
ON CONFLICT (id) DO NOTHING;

INSERT INTO solicitation_commodity_codes (solicitation_id, commodity_code)
VALUES ('active-copy-service', '60000'), ('active-roof-repair', '91000')
ON CONFLICT DO NOTHING;

INSERT INTO solicitation_documents
    (solicitation_id, original_filename, storage_path, extracted_text, extraction_status)
SELECT 'active-copy-service', 'copier-supplies.txt', 'seed/copier-supplies.txt',
       'The proposal includes copier toner cartridges and replacement parts.', 'completed'
WHERE NOT EXISTS (
    SELECT 1 FROM solicitation_documents
    WHERE solicitation_id = 'active-copy-service'
      AND original_filename = 'copier-supplies.txt'
);
