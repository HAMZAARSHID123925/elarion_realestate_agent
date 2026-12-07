# Phase 1 — founder approval sheet

**Policy recommendations remain PENDING. F14 historical installation alone was explicitly authorized and executed; see the tracker. No credential/key/synthetic-data activation is approved.**
Target: Neon damp-sun-42828904 / br-solitary-dawn-b400xlnv / neondb, disposable
development only. Better Auth selection, invitation-only access, optional blocks,
mandatory floors and building-wide active unit uniqueness are already approved;
they are not reopened here. No deployment, customer data or production approval.

Source: [Decision Log](DECISION_LOG.md), section 4 “Pending subitems” P01–P12 and
DL-P1-019–022; [Phase 1 SDD](../01-phases/PHASE_01_FOUNDATION.md), sections 4, 7–9;
[existing activation package](security/phase1-live-activation-plan.md). Recommendations
match current inactive candidates unless a required follow-up is explicitly stated.

## One approval matrix

“Blocks” identifies the affected operation, not every possible local task. Founder
policies require explicit owner confirmation; operational/technical parameters need
the named operator/reviewer as well. Secrets must never be supplied in this sheet.

| ID / type / source | Recommended default | Alternatives | Operational impact and activation gate |
|---|---|---|---|
| F01 Policy — P01/P02, DL-002 | Name one verified provisioning operator and a separately designated recovery authority; record reason and approval reference; no routine tenant-data access | Same named founder for both during pilot; second approved custodian | Names/authority must be supplied before bootstrap/recovery approval rows. **Blocks onboarding/recovery.** Name pilot company/recipient; building identity, scale and workflow block pilot acceptance, not security-only SQL installation. |
| F02 Policy — P02 | Verified intended first-admin recipient; idempotent activation; retain five-key final-admin safeguard; recovery adds verified replacement, never silently revives revoked access | Two initial approved admins; separately reviewed recovery policy | Founder must approve recipient, exact recipe and recovery authority. **Blocks first-admin activation.** No public company registration. |
| F03 Policy — P03, DL-004/005 | Company Admin: five administration keys plus eleven building-setup/executive keys defined below; no audit.read or implicit delegation | Separate access administrator and building operator; narrower explicit recipe | Approval authorizes an exact recipe, not arbitrary future grants. **Blocks real admin grants.** |
| F04 Policy — P03 | Manager: six property-operation keys below on named properties. Separate property.access.delegate only with explicit propertyReader role and three-key ceiling | Reader-only manager; no delegation initially; individually reviewed broader ceiling | No company/self/onward grants or directory enumeration. Real role IDs, properties and recipients required. **Blocks manager grants/delegation; may keep delegation disabled.** |
| F05 Policy — P03, DL-008 | Explicit grant start/end chosen per invitation; recommend finite intervals. Revoking delegator stops new/pending acceptance; accepted grants remain independent and separately revocable by Company Admin | End constrained to delegation/actor end; automatic cascade of accepted grants | Current candidate permits explicit null end and does not cascade. Approving a finite-only cap, containment or cascade needs a targeted SQL/UI change and new reviewed hashes. **Blocks affected delegation policy.** No implicit duration is selected. |
| F06 Policy — P03 | Deny multi-company staff admission initially, while retaining company-safe architecture | Explicit approved multi-company eligibility rules | Existing acceptance denies membership in another company. **Blocks only cross-company staff admission if an alternative is selected.** |
| F07 Operational — P04 | Invite-only, verified original recipient, single use, at most 24 hours; explicit resend rotates/supersedes; no automatic resend | Shorter expiry; owner-selected sender quotas | Current ownership challenge limit is 5/hour/capability, not a staff-inviter quota. Confirm invitation/resend abuse limits; a new inviter quota needs a guard. **Blocks invitations/email activation.** |
| F08 Technical settings — P04, DL-020 | Existing email/password candidate: 8-hour session, 30-minute update age; fresh session and DB permissions each protected call; no cookie authorization cache | Shorter session; reviewed idle/device controls | Confirm exact HTTPS origin and trusted proxy/address source; missing deployment evidence fails closed. **Blocks live Auth composition.** Provider choice itself is already approved. |
| F09 Technical settings — P04 | Password reset/verification 15 minutes; passwords 15–128 characters; generic responses and replay denial | Shorter expiry; reviewed stronger policy | Confirm settings and recovery email delivery; never public or implicit account creation. **Blocks live recovery/Auth flows.** |
| F10 Operational — P04 | Proposed Resend adapter with a dedicated verified sender/domain, suppression and stable request idempotency; no automatic uncertain retry | Another reviewed provider; remain disconnected | Founder supplies provider/sender selection; operator verifies domain/credential and retained-lease reconciliation. **Blocks all real email/onboarding.** API submission is not inbox delivery. |
| F11 Operational + technical — DL-022 | Name key custodian and backup/incident owner; separate CSPRNG signing/outbox/limiter keys and Auth secret; secret storage outside Git; explicit validity/rotation and retained outbox key IDs | Reviewed managed secret store; manually controlled development-only secrets | Confirm store, rotation schedule, overlap and queue retention. No generated key or credential in this document. **Blocks signing/encryption activation.** Crypto assurance is a separate review gate. |
| F12 Policy + operational — PUBLIC TEMP | Keep effective-TEMP denial. Inventory every connected service/consumer, then separately approve narrowly reviewed Package B and explicit necessary consumer grants | Retain PUBLIC TEMP and keep runtime/Auth/mail disabled; reviewed isolation alternative | PostgreSQL has no per-role DENY override. Known ACL roles are not a complete consumer inventory. **Blocks restricted live login.** This sheet does not execute or blanket-approve Package B or provider-role changes. |
| F13 Execution approval — DL-019/022 | Separate runtime/Auth/mail login credentials; helper owners remain NOLOGIN/NOBYPASSRLS; direct owner is operator-only | Keep all credentials inactive | Exact role/TLS/effective privileges and target must pass. **Blocks application/worker connections.** Credential activation is separate from SQL installation approval. |
| F14 Execution approval — existing package | Approve only the frozen seven-file assembly, exact target, SQL/bundle/operator hashes and one transaction; no keys/recipes/users/business seeds | Continue offline; request bounded corrections and re-review | Separate explicit write approval plus independent technical review required. **Historical seven-file NOLOGIN installation explicitly authorized and completed (2026-10-29 tracker); new Milestone F writes remain pending.** Policy approval alone is not execution consent. |
| F15 Policy — P08, DL-013 | Minimal building name/location, optional type/paired area, UUID identity; recommend no property-name uniqueness; explicit Pakistan timezone rather than server inference | Mandatory structured address, approved catalogs/lengths, property-name uniqueness or another zone | Existing technical input caps are not approved business requirements. Confirm catalogs/required fields/timezone before dependent pilot forms/config; timezone support may need a forward change. **Blocks affected pilot workflows, not security-only installation.** |
| F16 Policy — P05/P09 | Keep audit reading/export disabled and no purge during disposable tests; name authorized audit audience, retention and incident owner before customer use | Reviewed limited auditor view/retention schedule | Audit writes stay atomic. No arbitrary profile/support access. **Blocks audit disclosure and live-data retention operations; P1 can omit audit reads.** |
| F17 Operational — P09, DL-014 | Existing disposable development target and synthetic data only; choose region/residency/budget, backup/restore targets, retention and named incident owner before staging/pilot | Defer hosting/pilot; separately approved environment | **Blocks customer-data/staging/deployment acceptance**, not offline work. No paid infrastructure is approved. |
| F18 Deferred policy — P06/P07/P10/P11, DL-021 | Defer resident-sensitive data/support access, attachments/storage provider/categories/scanning/retention, final rebrand, later archive dependencies and all later operational/financial/legal policies | Explicit future bounded phase decision | **Does not block bounded P1 development activation while features remain absent.** Billing, resident/ownership/occupancy, WhatsApp/AI, lease/legal and later approval thresholds remain pending; permanent developer-sales exclusions cannot be reopened as placeholders. |

Permission recipe expansion (from `src/server/auth/role-proposals.ts`): Admin's five
keys are company.members.read/invite/manage, company.roles.manage and
property.access.manage. Building setup adds property.read/create/update/archive/restore,
unit.read/create/update/archive/restore and dashboard.executive.read. Manager has
property.read/update, unit.read/create/update and dashboard.property.read. Reader
has property.read, unit.read and dashboard.property.read. Slash notation expands
to separate dotted keys; titles never confer permission. All remain inactive.

## Gate classification — no approvals inferred

Codes: **E** existing confirmed mechanism may remain implemented locally; **P**
explicit founder policy choice; **O** named person/provider/configuration evidence;
**W** separately authorized database/credential write. Multiple codes identify
distinct outstanding parts of one row. E does not approve a proposed default.

| Entry | Classification | Exact remaining confirmation |
|---|---|---|
| F01 | E / P / O / W | Restricted provisioning exists; name operator, recovery authority, pilot company and recipient before controlled approval records. |
| F02 | E / P / O / W | Invite-only verified activation exists; confirm recipient, first-admin recipe and recovery/final-admin policy before provisioning records. |
| F03 | P / W | Approve exact five-plus-eleven-key admin recipe; no automatic role seeding. |
| F04 | E / P / O / W | Property-only delegation boundary is confirmed; approve six-key manager/three-key reader ceilings, real scopes and recipients. |
| F05 | P | Select finite/null intervals and accepted-grant independence versus containment/cascade; changed semantics require implementation and fresh SQL review before W. |
| F06 | P | Confirm current deny-multi-company admission candidate or specify eligibility; safe denial remains until then. |
| F07 | E / P / O | Invitation-only/recipient binding confirmed; approve expiry, resend/abuse limits and operational sender before real delivery. |
| F08 | E / P / O | Better Auth selected; confirm session settings, HTTPS origin and trusted proxy source before binding composition. |
| F09 | P / O | Confirm password/reset/verification settings and verified recovery delivery configuration. |
| F10 | P / O | Choose provider and exact verified sender/domain; operator supplies secret outside this document. Resend remains a candidate. |
| F11 | P / O / W | Name custodian/backup/incident owner; select secret store, rotation/overlap/retention; separately authorize protected DB key installation. |
| F12 | P / O / W | Inventory actual TEMP consumers; separately approve reviewed Package B or keep restricted logins disabled. No provider changes implied. |
| F13 | O / W | Approve activation of separate restricted credentials; verify effective TLS/ACL/role state. Helper owners stay NOLOGIN. |
| F14 | W | Exact frozen-package write authorization after technical review; policy confirmation is insufficient. |
| F15 | E / P / O | Optional blocks/mandatory floors/active unit uniqueness confirmed; settle field/catalog/timezone choices for pilot acceptance. |
| F16 | P / O | Audit writes exist; disclosure/retention/audience and incident responsibility require policy; reads/exports stay disabled. |
| F17 | E / P / O | Disposable development target confirmed; pilot region/budget/restore/incident requirements remain separate. |
| F18 | P — deferred | Deferred sensitive records/storage/later-phase choices remain unresolved; no gate while absent from bounded P1 activation. |

None of F01–F18 becomes wholly approved merely because its E component exists.
T01–T04 below are technical evidence gates, not policies that a founder vote can
substitute for. The independent-review handoff is
[security review scope and reproduction](security/phase1-independent-review.md).

## Technical gates — not founder policy votes

- **T01 Crypto:** independent WebCrypto API checks and actual PostgreSQL MAC/RLS
  tests are evidence, not independent-person audit or constant-time certification.
  DL-P1-022 timing/key-custody/security review remains required; founder approval
  cannot waive a failed verifier or replace missing technical assurance.
- **T02 Concurrency:** role/tenant, rollback, replay, pool reuse and queued callers
  can run offline. Native PostgreSQL 18 tools/disposable target are unavailable;
  independent backend revoke/write, archive/child, invitation and worker contention
  remain unproven. Do not report the generic native duplicate-key probe as full
  UnitRally acceptance. The guarded actual-application rehearsal and its missing
  prerequisite are documented in the review handoff; executing `--check` alone
  does not supply native scheduling evidence.
- **T03 Frozen package:** retain exact SQL/operator hashes, no permissive PUBLIC
  policies, forced RLS, narrow definer ownership/search paths and fresh role checks.
  Forward Drizzle reconciliation and uncertain-COMMIT recovery must pass. Any
  substantive failure stops execution, even after policies have been approved.
- **T04 Operations:** verify sender/domain, secret binding, restricted credentials,
  current target/ACL inventory and application composition in controlled synthetic
  development acceptance. These checks cannot be replaced by an approval record.

## Definitive first-activation checklist

**Development-only clarification from the latest founder task:** this checklist
describes full live/pilot activation. The [existing plan's development readiness
levels](security/phase1-live-activation-plan.md#development-versus-productionpilot-readiness)
separate isolated synthetic tests and inert NOLOGIN installation from restricted
Neon login and production/pilot. F01–F18 remain PENDING. Temporary `.invalid`
operator/admin/manager recipes and a local non-sending inbox may be exercised
offline; that does not approve remote recipes/accounts or actual founder policies.
Real identities/recovery, production sender/custody/hosting and qualified independent
human review remain production/pilot gates. Effective RLS/TLS/role verification,
exact write approval, safe key binding and genuine native acceptance still apply
to database-backed development; no security checks are waived by this distinction.

1. Record each applicable F-row choice and named identities in explicit founder
   confirmation; mark none approved automatically. Resolve T01–T03 before execution.
   Choices requiring code/SQL changes must be implemented/reviewed before obtaining
   new exact-package approval. No secrets in chat, Git or approval metadata.
2. Run `npm run activation:check`, `npx tsx scripts/execute-activation.ts --check`,
   `npm run db:reconcile`, application/security tests and fresh SELECT-only preflight
   on the exact target. Reject any baseline/hash/inventory drift; do not update a
   baseline to force a pass. Establish the approved recovery point/operator.
3. Obtain separate exact seven-file installation authorization and an approved
   record binding bundleHash, sqlHash, operatorHash, baseline, reference and date.
   The existing example remains PROPOSED_NOT_APPROVED. **Stop until authorized.**
4. Authorized operator alone runs the existing guarded executor: one write
   transaction, final foundation locks/recheck, all candidate gates, combined
   postconditions and one COMMIT. Independent read-only reconciliation must prove
   the complete installation. Failure stops; uncertain COMMIT never auto-retries.
   This step installs NOLOGIN security infrastructure, not an operating application.
5. With separate explicit approvals, resolve PUBLIC TEMP, provision restricted
   credentials, bind keys/custody/rotation, approved operator/admin recipes and email
   provider. Keep helper roles NOLOGIN and migration credentials out of ordinary
   application processes. Verify effective permissions and TLS as those roles.
6. Review/bind existing prepared composition, trusted proxy and worker explicitly;
   preserve disabled public signup and demo separation. Stage approved first-company
   intent and verify intended first admin only after live user/email/data approval.
7. Run real restricted-session synthetic acceptance: login/reset/replay, first-admin
   idempotency, two-company/property denials, ceiling/self-escalation, fresh revocation,
   persistent hierarchy/uniqueness/archive/restore, atomic audit, pool isolation,
   worker lease/delivery ambiguity and authorized dashboard counts; desktop/mobile.
   Any failed security/workflow test blocks live use.
8. Record non-secret evidence and exact hashes. Customer pilot, production hosting,
   Git commit/push and deployment remain separate approvals, never automatic outcomes.

Current package: [existing plan and exact hashes](security/phase1-live-activation-plan.md).
No new SQL or approval package accompanies this sheet. **Readiness: NOT READY for
full live activation until the applicable F/T gates pass.**
