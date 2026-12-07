# Phase 3 — Monthly Service Charges, Billing and Collections

Status: local implementation draft; no policy, permission or migration approval.
Source: Master SDD M03/WF03, ERD section 3.3, Roles sections 8 and 13, latest
founder Phase 3 instruction. No approved Phase 3 SDD existed before this task.
Existing founder decisions are unchanged. Developer sales remain excluded.

## Local financial contract

- PKR integer minor-unit strings in DTOs; BigInt arithmetic; PostgreSQL bigint.
  Positive amounts have at most 15 digits: a technical representation bound, not
  an approval/spending threshold. No authoritative floating-point balances.
- Explicit fixed monthly building rules and optional additive selected-unit rules.
  Effective intervals are half-open; overlapping code/applicability rejects.
  Open rates can only be closed today/future, then an adjacent version inserted.
  Partial-month proration and area-based rounding are disabled pending policy.
- One candidate invoice per company/property/unit/month. Explicit selection and
  due date. Generation creates drafts, skips existing bills unchanged and never
  adds old balances as new charges. A separate issue command freezes lines,
  unit label and total. No automatic issue, notice, tax or penalty.
- Unit accounts are synthetic operational references, not owner/resident debt
  assignments. Persons/occupancy never imply payer liability.
- Cash/bank evidence starts pending. Separate verifier identity is required;
  the recorder cannot verify/post their payment. Verification alone does not
  allocate funds. Exact explicit allocations must consume the entire payment,
  within issued balances in the same property. Multiple bills/partial payments
  are supported; unapplied credits and excess auto-allocation are blocked.
- Reference proposal: company + method + normalized ASCII manual reference is
  unique even after reversal. ASCII uppercase/space normalization is deterministic
  with PostgreSQL C collation. Non-ASCII references reject explicitly. This is a
  conservative local candidate, not approval of bank-account/reference policy.
- Company-unique receipt UUID identifiers have a DEMO prefix; no legal sequential
  numbering policy is invented. Printable local layout is watermarked. Receipt
  payer label, bill unit label, allocations and post-allocation balances remain immutable historical snapshots. The print view excludes current-balance commentary.
- Full posting reversal appends reviewer/reason/current posting date; original
  payment, allocations and receipt remain. Receipt void is derived from reversal.
  Balances reopen. Reversal does not refund or move money. Partial reversal,
  credits/write-offs, replacement receipt and issued-bill correction are blocked.
- Invoice cohort KPIs: issued selected-month totals; net posted allocated amounts
  recognized through as-of date; remaining = billed minus those allocations;
  overdue = remaining where explicit due date precedes as-of date. Recognition
  uses receipt posting date, never backdates a posting to evidence received date.
  Trend lists show posting and reversal amounts separately by their posting month.
  Unit statements retain all issued periods. No grace period is assumed.

## Implementation and persistence boundary

Shared strict contracts and atomic memory specification live in src/lib/billing.
Server service validates company/property output. Prepared PostgreSQL repository
uses normalized tables, parameterized values, serialized property workspace
revision, durable request fingerprints and an atomic audit callback. Audit events
link request and affected invoice identifiers. No credentials/connections exist
in this module. Its BillingUnitOfWork is an inactive trusted integration contract:
it must resolve fresh Better Auth identity, approved module/action/property grants,
signed DB transaction identity, safe restricted role, READ COMMITTED isolation and
revocations, and atomically commit audit and business rows. No live provider exists. Do not activate this adapter by granting broad raw DML. Production needs a reviewed command-only helper/RLS/audit boundary and safe error/uncertain-commit handling; the injected contract alone is not proof of database authorization.
No owner fallback, environment activation flag or Phase 1/2 permission reuse.
/secure/billing and /api/billing fail closed without customer records.

Separate nine-table model: billing_rates, billing_invoices, billing_invoice_lines,
billing_payments, billing_allocations, billing_receipts, billing_reversals,
billing_workspaces, billing_requests. Composite tenant/property/unit FKs, natural
keys, exact-money/date checks, rate exclusion, immutable financial transition
triggers and deferred aggregate checks are included. All nine tables have forced
restrictive-deny RLS and no ordinary data grants; trigger functions are invoker
functions with fixed search_path and no PUBLIC/runtime/Auth/mail execution.
Runtime helper ownership/financial policies require separate review before writes.

Offline generation: `npx tsx scripts/generate-phase3-candidate.ts`. Outputs only
`db/phase3-candidates/0004_billing_candidate.sql`, snapshot and hash manifest,
parented to Phase 2 candidate snapshot. Phase 1/2 SQL and applied Drizzle journal
are unchanged. New candidate has BEGIN/COMMIT, no remote executor or activation.
Do not run migration/reset commands. The Phase 2 candidate is not live-applied.

## Demo and design review

Run npm run dev in this isolated worktree and open /billing-demo. Tabs cover
Overview, Monthly Bills, Generate Bills, Bill Details, Record Payment, Receipt
Detail/Print, Outstanding Dues, Payment History, Service Charges and Financial
Dashboard. Nested routes use /bill/:id, /receipt/:id and /unit/:id. Demo starts
empty: configure an illustrative charge, preview selected units, generate drafts,
issue, record evidence, switch to Demo reviewer, verify, explicitly allocate/post.
Use Demo preparer for another payment; reviewer may reverse a posting with reason.
Memory survives client navigation and resets on refresh. No localStorage or real
customer records. Actor selectors are fixtures, not approved role defaults.

Existing UnitRally tokens/shell are reused. Latest founder branding instruction
(Lime/Cream/Charcoal/Geist) takes precedence over older generic design tokens.
Ten desktop and one mobile Stitch references were added in existing project
6677561350982159393. No prior screen or global design system was edited. See
.stitch/designs/PHASE3_REFERENCES.md for IDs and unsupported generated copy.
Downloaded HTML is a visual reference, not executable application code. Example
16,000/4,000/12,000 figures are design scenarios, never static application KPIs.

## Remaining founder policies and security gates

Pending: payer liability and reassignment rules; numbering/legal receipt format;
tax treatment; penalties/grace; refunds/credits/write-offs; excess/unapplied funds;
backdated corrections; reference identity and payment-method verification evidence;
financial permission/PII/export audiences and approval/delegation ceilings; charge
approval, due-date/proration/rounding policies. None is marked approved.
Live activation also requires Phase 1 trusted login/security activation (deferred),
Phase 2 migration/security review, Phase 3 trusted UoW/RLS/audit helpers, restricted
role grants and independently reviewed migration approval. No Neon troubleshooting
or remote write belongs to this task. Native multi-backend races and live browser
persistence remain unverified; embedded PostgreSQL is not that evidence.
