-- P11-3: the assistant's name and tone per company (e.g. "Ava" from Maple Ridge Properties).
-- Run on the dev branch first; main only after a backup and approval.
ALTER TABLE companies ADD COLUMN IF NOT EXISTS assistant_name TEXT;
ALTER TABLE companies ADD COLUMN IF NOT EXISTS assistant_tone TEXT NOT NULL DEFAULT 'warm';
DO $$ BEGIN
    ALTER TABLE companies ADD CONSTRAINT companies_assistant_tone_check
        CHECK (assistant_tone IN ('warm', 'professional', 'friendly', 'calm'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
    ALTER TABLE companies ADD CONSTRAINT companies_assistant_name_check
        CHECK (assistant_name IS NULL OR assistant_name ~ '^[A-Za-z][A-Za-z .''-]{0,29}$');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
