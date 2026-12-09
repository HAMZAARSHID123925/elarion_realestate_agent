-- Migration 013: store every phone number in E.164 and every email in lower case (bug C2).
--
-- Tenant lookup compares the normalized contact exactly (mcp_server.py
-- lookup_tenant), so stored values must use the same format as
-- langgraph_agent/app/utils/phone.py normalize_contact():
--   "923710151072" -> "+923710151072"   (WhatsApp style, no "+")
--   "03710151072"  -> "+923710151072"   (national, country code 92)
--   "0092 371..."  -> "+92371..."
--   spaces, dashes, dots, brackets removed; emails lower-cased.
-- Idempotent: already-normalized values are left as they are.
-- A row is skipped (left unchanged) if its normalized value would collide
-- with another tenant's contact (phone_or_email is UNIQUE); such rows are
-- reported by the SELECT at the end and need a manual decision.

CREATE OR REPLACE FUNCTION pg_temp.elarion_e164(raw TEXT, cc TEXT DEFAULT '92')
RETURNS TEXT LANGUAGE plpgsql IMMUTABLE AS $$
DECLARE
    t TEXT;
    digits TEXT;
BEGIN
    IF raw IS NULL THEN RETURN NULL; END IF;
    IF position('@' IN raw) > 0 THEN RETURN lower(btrim(raw)); END IF;
    t := regexp_replace(btrim(raw), '[\s\-.()/]', '', 'g');
    IF t = '' THEN RETURN raw; END IF;
    IF left(t, 1) = '+' THEN digits := substr(t, 2);
    ELSIF left(t, 2) = '00' THEN digits := substr(t, 3);
    ELSIF left(t, 1) = '0' THEN digits := cc || substr(t, 2);
    ELSE digits := t;
    END IF;
    IF digits !~ '^[0-9]{8,15}$' THEN RETURN raw; END IF;  -- not a phone number: leave it
    RETURN '+' || digits;
END $$;

UPDATE tenants t
SET    phone_or_email = pg_temp.elarion_e164(t.phone_or_email)
WHERE  t.phone_or_email IS DISTINCT FROM pg_temp.elarion_e164(t.phone_or_email)
  AND  NOT EXISTS (
         SELECT 1 FROM tenants o
         WHERE  o.tenant_id <> t.tenant_id
           AND  o.phone_or_email = pg_temp.elarion_e164(t.phone_or_email));

ALTER TABLE tenants ADD COLUMN IF NOT EXISTS tenant_phone TEXT;
UPDATE tenants
SET    tenant_phone = pg_temp.elarion_e164(tenant_phone)
WHERE  tenant_phone IS DISTINCT FROM pg_temp.elarion_e164(tenant_phone);

UPDATE vendors
SET    phone = pg_temp.elarion_e164(phone)
WHERE  phone IS DISTINCT FROM pg_temp.elarion_e164(phone);

-- Rows that could not be normalized because of a collision (expected: none).
SELECT tenant_id, phone_or_email AS left_unchanged
FROM   tenants t
WHERE  t.phone_or_email IS DISTINCT FROM pg_temp.elarion_e164(t.phone_or_email);
