-- Migration 015: properties.country, so emergency replies give the right number.
--
-- The maintenance emergency reply told every tenant to call 1122 (Pakistan's
-- Rescue number). The number now comes from the property's country
-- (app/utils/emergency_numbers.py: US 911, UK 999, PK 1122, ...); properties
-- without a country get "call your local emergency services".
-- ISO 3166-1 alpha-2 code (e.g. 'PK', 'US', 'GB'). Additive and idempotent:
-- existing rows keep NULL until someone sets their country.

ALTER TABLE properties ADD COLUMN IF NOT EXISTS country VARCHAR(2);

COMMENT ON COLUMN properties.country IS
    'ISO 3166-1 alpha-2 country code; picks the emergency number in tenant replies';
