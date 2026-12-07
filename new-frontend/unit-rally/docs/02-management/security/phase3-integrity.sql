-- OFFLINE ONLY: no ordinary application grants or live allow policies.
CREATE FUNCTION public.billing_rate_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Rate history is retained'; END IF;
 PERFORM 1 FROM public.properties WHERE company_id=NEW.company_id AND id=NEW.property_id FOR UPDATE;
 IF TG_OP='UPDATE' AND (OLD.end_date IS NOT NULL OR NEW.end_date IS NULL OR NEW.end_date<(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date OR (to_jsonb(NEW)-'end_date')<>(to_jsonb(OLD)-'end_date')) THEN RAISE EXCEPTION 'Only future closing of an open rate is allowed'; END IF;
 IF EXISTS(SELECT 1 FROM public.billing_rates r WHERE r.company_id=NEW.company_id AND r.property_id=NEW.property_id AND r.id<>NEW.id AND r.code=NEW.code AND (r.unit_id IS NULL OR NEW.unit_id IS NULL OR r.unit_id=NEW.unit_id) AND daterange(r.start_date,r.end_date,'[)')&&daterange(NEW.start_date,NEW.end_date,'[)')) THEN RAISE EXCEPTION 'Overlapping charge applicability'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER billing_rate_guard BEFORE INSERT OR UPDATE OR DELETE ON public.billing_rates FOR EACH ROW EXECUTE FUNCTION public.billing_rate_guard();
ALTER TABLE public.billing_rates ADD CONSTRAINT billing_rate_intervals EXCLUDE USING gist (company_id WITH =,property_id WITH =,code WITH =,(coalesce(unit_id,'00000000-0000-0000-0000-000000000000'::uuid)) WITH =,daterange(start_date,end_date,'[)') WITH &&);
CREATE FUNCTION public.billing_row_guard() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
DECLARE p public.billing_payments%ROWTYPE; i public.billing_invoices%ROWTYPE;
BEGIN
 IF TG_OP='DELETE' THEN RAISE EXCEPTION 'Financial history cannot be deleted'; END IF;
 IF TG_TABLE_NAME='billing_invoices' THEN
  IF TG_OP='INSERT' AND NEW.state<>'draft' THEN RAISE EXCEPTION 'Create a draft before issuance'; END IF;
  IF TG_OP='UPDATE' THEN
   IF OLD.state<>'draft' OR (to_jsonb(NEW)-'state'-'issued_at')<>(to_jsonb(OLD)-'state'-'issued_at') THEN RAISE EXCEPTION 'Invoice snapshot is immutable'; END IF;
   IF NEW.state='issued' AND (NEW.total_minor<>(SELECT coalesce(sum(amount_minor),0) FROM public.billing_invoice_lines WHERE company_id=NEW.company_id AND property_id=NEW.property_id AND invoice_id=NEW.id) OR NEW.issued_at<>(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date) THEN RAISE EXCEPTION 'Invoice totals or issue date invalid'; END IF;
  END IF;
  IF NOT EXISTS(SELECT 1 FROM public.units u JOIN public.floors f ON f.company_id=u.company_id AND f.property_id=u.property_id AND f.id=u.floor_id JOIN public.properties b ON b.company_id=u.company_id AND b.id=u.property_id LEFT JOIN public.blocks k ON k.company_id=f.company_id AND k.property_id=f.property_id AND k.id=f.block_id WHERE u.company_id=NEW.company_id AND u.property_id=NEW.property_id AND u.id=NEW.unit_id AND u.unit_number=NEW.unit_name AND u.archived_at IS NULL AND f.archived_at IS NULL AND b.archived_at IS NULL AND (f.block_id IS NULL OR k.archived_at IS NULL)) THEN RAISE EXCEPTION 'Active hierarchy required'; END IF;
 ELSIF TG_TABLE_NAME='billing_invoice_lines' THEN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Line snapshots are immutable'; END IF;
  SELECT * INTO STRICT i FROM public.billing_invoices WHERE company_id=NEW.company_id AND property_id=NEW.property_id AND id=NEW.invoice_id FOR UPDATE;
  IF i.state<>'draft' OR NOT EXISTS(SELECT 1 FROM public.billing_rates r WHERE r.company_id=NEW.company_id AND r.property_id=NEW.property_id AND r.id=NEW.rate_id AND r.code=NEW.code AND r.name=NEW.description AND r.amount_minor=NEW.amount_minor AND (r.unit_id IS NULL OR r.unit_id=i.unit_id) AND r.start_date<=i.billing_period AND (r.end_date IS NULL OR r.end_date>=(i.billing_period+interval '1 month')::date)) THEN RAISE EXCEPTION 'Invalid frozen charge snapshot'; END IF;
 ELSIF TG_TABLE_NAME='billing_payments' THEN
  IF TG_OP='INSERT' THEN
   IF NEW.state<>'pending' THEN RAISE EXCEPTION 'Payment starts as pending evidence'; END IF;
   IF NOT EXISTS(SELECT 1 FROM public.billing_invoices WHERE company_id=NEW.company_id AND property_id=NEW.property_id AND id=NEW.invoice_id AND state='issued') THEN RAISE EXCEPTION 'Issued invoice required'; END IF;
  ELSE
   IF (to_jsonb(NEW)-'state'-'verified_by'-'verification')<>(to_jsonb(OLD)-'state'-'verified_by'-'verification') OR NOT ((OLD.state='pending' AND NEW.state='verified') OR (OLD.state='verified' AND NEW.state='posted' AND NEW.verified_by=OLD.verified_by AND NEW.verification=OLD.verification)) THEN RAISE EXCEPTION 'Invalid immutable payment transition'; END IF;
  END IF;
  IF NEW.received_date>(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date THEN RAISE EXCEPTION 'Future evidence date invalid'; END IF;
 ELSIF TG_TABLE_NAME='billing_allocations' THEN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Allocations are append-only'; END IF;
  SELECT * INTO STRICT p FROM public.billing_payments WHERE company_id=NEW.company_id AND property_id=NEW.property_id AND id=NEW.payment_id FOR UPDATE;
  SELECT * INTO STRICT i FROM public.billing_invoices WHERE company_id=NEW.company_id AND property_id=NEW.property_id AND id=NEW.invoice_id FOR UPDATE;
  IF p.state NOT IN ('verified','posted') OR i.state<>'issued' OR EXISTS(SELECT 1 FROM public.billing_receipts WHERE company_id=p.company_id AND payment_id=p.id) OR EXISTS(SELECT 1 FROM public.billing_reversals WHERE company_id=p.company_id AND payment_id=p.id) THEN RAISE EXCEPTION 'Allocation requires a new verified posting'; END IF;
 ELSIF TG_TABLE_NAME='billing_receipts' THEN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Receipts are immutable; reverse instead'; END IF;
  SELECT * INTO STRICT p FROM public.billing_payments WHERE company_id=NEW.company_id AND property_id=NEW.property_id AND id=NEW.payment_id;
  IF NEW.details IS DISTINCT FROM (SELECT coalesce(jsonb_agg(jsonb_build_object('invoiceId',inv.id::text,'unitName',inv.unit_name,'period',to_char(inv.billing_period,'YYYY-MM'),'total',inv.total_minor::text,'allocated',a.amount_minor::text,'balanceAfter',(inv.total_minor-coalesce((SELECT sum(x.amount_minor) FROM public.billing_allocations x JOIN public.billing_payments q ON q.company_id=x.company_id AND q.property_id=x.property_id AND q.id=x.payment_id WHERE x.company_id=inv.company_id AND x.property_id=inv.property_id AND x.invoice_id=inv.id AND q.state='posted' AND NOT EXISTS(SELECT 1 FROM public.billing_reversals z WHERE z.company_id=q.company_id AND z.payment_id=q.id)),0))::text) ORDER BY inv.id),'[]'::jsonb) FROM public.billing_allocations a JOIN public.billing_invoices inv ON inv.company_id=a.company_id AND inv.property_id=a.property_id AND inv.id=a.invoice_id WHERE a.company_id=NEW.company_id AND a.property_id=NEW.property_id AND a.payment_id=NEW.payment_id) THEN RAISE EXCEPTION 'Receipt snapshot does not match posting'; END IF;
  IF p.state<>'posted' OR NEW.receipt_number<>'DEMO-RCP-'||NEW.id::text OR NEW.receipt_date<>(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date THEN RAISE EXCEPTION 'Demo receipt requires current verified posting'; END IF;
 ELSIF TG_TABLE_NAME='billing_reversals' THEN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Reversals are append-only'; END IF;
  SELECT * INTO STRICT p FROM public.billing_payments WHERE company_id=NEW.company_id AND property_id=NEW.property_id AND id=NEW.payment_id FOR UPDATE;
  IF p.state<>'posted' OR NEW.actor_id=p.recorded_by OR NEW.reversal_date<>(CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Karachi')::date THEN RAISE EXCEPTION 'Current reviewed reversal required'; END IF;
 ELSIF TG_TABLE_NAME='billing_requests' THEN
  IF TG_OP<>'INSERT' THEN RAISE EXCEPTION 'Idempotency records are immutable'; END IF;
 END IF;
 RETURN NEW;
END $$;
CREATE FUNCTION public.billing_validate_totals() RETURNS trigger LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog,pg_temp AS $$
BEGIN
 IF EXISTS(SELECT 1 FROM public.billing_payments p WHERE p.company_id=NEW.company_id AND p.property_id=NEW.property_id AND ((p.state='posted' AND (p.amount_minor<>(SELECT coalesce(sum(a.amount_minor),0) FROM public.billing_allocations a WHERE a.company_id=p.company_id AND a.payment_id=p.id) OR 1<>(SELECT count(*) FROM public.billing_receipts r WHERE r.company_id=p.company_id AND r.payment_id=p.id))) OR (p.state<>'posted' AND EXISTS(SELECT 1 FROM public.billing_allocations a WHERE a.company_id=p.company_id AND a.payment_id=p.id)))) THEN RAISE EXCEPTION 'Payment/receipt allocation totals disagree'; END IF;
 IF EXISTS(SELECT 1 FROM public.billing_invoices i WHERE i.company_id=NEW.company_id AND i.property_id=NEW.property_id AND i.total_minor<(SELECT coalesce(sum(a.amount_minor),0) FROM public.billing_allocations a JOIN public.billing_payments p ON p.company_id=a.company_id AND p.property_id=a.property_id AND p.id=a.payment_id WHERE a.company_id=i.company_id AND a.property_id=i.property_id AND a.invoice_id=i.id AND p.state='posted' AND NOT EXISTS(SELECT 1 FROM public.billing_reversals r WHERE r.company_id=p.company_id AND r.payment_id=p.id))) THEN RAISE EXCEPTION 'Invoice overpayment'; END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER billing_invoices_guard BEFORE INSERT OR UPDATE OR DELETE ON public.billing_invoices FOR EACH ROW EXECUTE FUNCTION public.billing_row_guard();
CREATE TRIGGER billing_invoice_lines_guard BEFORE INSERT OR UPDATE OR DELETE ON public.billing_invoice_lines FOR EACH ROW EXECUTE FUNCTION public.billing_row_guard();
CREATE TRIGGER billing_payments_guard BEFORE INSERT OR UPDATE OR DELETE ON public.billing_payments FOR EACH ROW EXECUTE FUNCTION public.billing_row_guard();
CREATE TRIGGER billing_allocations_guard BEFORE INSERT OR UPDATE OR DELETE ON public.billing_allocations FOR EACH ROW EXECUTE FUNCTION public.billing_row_guard();
CREATE TRIGGER billing_receipts_guard BEFORE INSERT OR UPDATE OR DELETE ON public.billing_receipts FOR EACH ROW EXECUTE FUNCTION public.billing_row_guard();
CREATE TRIGGER billing_reversals_guard BEFORE INSERT OR UPDATE OR DELETE ON public.billing_reversals FOR EACH ROW EXECUTE FUNCTION public.billing_row_guard();
CREATE TRIGGER billing_requests_guard BEFORE INSERT OR UPDATE OR DELETE ON public.billing_requests FOR EACH ROW EXECUTE FUNCTION public.billing_row_guard();
CREATE CONSTRAINT TRIGGER billing_payments_totals AFTER INSERT OR UPDATE ON public.billing_payments DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.billing_validate_totals();
CREATE CONSTRAINT TRIGGER billing_allocations_totals AFTER INSERT OR UPDATE ON public.billing_allocations DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.billing_validate_totals();
CREATE CONSTRAINT TRIGGER billing_receipts_totals AFTER INSERT OR UPDATE ON public.billing_receipts DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.billing_validate_totals();
CREATE CONSTRAINT TRIGGER billing_reversals_totals AFTER INSERT OR UPDATE ON public.billing_reversals DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.billing_validate_totals();
ALTER TABLE public.billing_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_rates FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_rates_deny ON public.billing_rates AS RESTRICTIVE FOR ALL TO PUBLIC USING(false) WITH CHECK(false);
REVOKE ALL ON public.billing_rates FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
ALTER TABLE public.billing_invoices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_invoices FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_invoices_deny ON public.billing_invoices AS RESTRICTIVE FOR ALL TO PUBLIC USING(false) WITH CHECK(false);
REVOKE ALL ON public.billing_invoices FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
ALTER TABLE public.billing_invoice_lines ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_invoice_lines FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_invoice_lines_deny ON public.billing_invoice_lines AS RESTRICTIVE FOR ALL TO PUBLIC USING(false) WITH CHECK(false);
REVOKE ALL ON public.billing_invoice_lines FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
ALTER TABLE public.billing_payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_payments FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_payments_deny ON public.billing_payments AS RESTRICTIVE FOR ALL TO PUBLIC USING(false) WITH CHECK(false);
REVOKE ALL ON public.billing_payments FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
ALTER TABLE public.billing_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_allocations FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_allocations_deny ON public.billing_allocations AS RESTRICTIVE FOR ALL TO PUBLIC USING(false) WITH CHECK(false);
REVOKE ALL ON public.billing_allocations FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
ALTER TABLE public.billing_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_receipts FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_receipts_deny ON public.billing_receipts AS RESTRICTIVE FOR ALL TO PUBLIC USING(false) WITH CHECK(false);
REVOKE ALL ON public.billing_receipts FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
ALTER TABLE public.billing_reversals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_reversals FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_reversals_deny ON public.billing_reversals AS RESTRICTIVE FOR ALL TO PUBLIC USING(false) WITH CHECK(false);
REVOKE ALL ON public.billing_reversals FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
ALTER TABLE public.billing_workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_workspaces FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_workspaces_deny ON public.billing_workspaces AS RESTRICTIVE FOR ALL TO PUBLIC USING(false) WITH CHECK(false);
REVOKE ALL ON public.billing_workspaces FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
ALTER TABLE public.billing_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.billing_requests FORCE ROW LEVEL SECURITY;
CREATE POLICY billing_requests_deny ON public.billing_requests AS RESTRICTIVE FOR ALL TO PUBLIC USING(false) WITH CHECK(false);
REVOKE ALL ON public.billing_requests FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
REVOKE ALL ON FUNCTION public.billing_rate_guard(),public.billing_row_guard(),public.billing_validate_totals() FROM PUBLIC,unitrally_runtime,unitrally_auth_runtime,unitrally_mail_runtime;
