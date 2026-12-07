# P1-T02H — Negative security acceptance plan

Status: PREPARED, NOT EXECUTED AGAINST APPLICATION DATA. No schema fixture exists.
The read-only runtime-role-negative-tests.sql diagnoses capabilities without
impersonating the runtime role. Current TEMP denial is false until approved
hardening. Empty relation/routine inventories make object-denial results vacuous.

## Read-only evidence now

Run the verification and negative-catalog artifacts separately with the verified
direct operator connection and startup default_transaction_read_only=on. Require
the exact target first. No SET ROLE, DML, grants, role activation or function calls
with side effects. Require exactly one runtime row; booleans must be true AFTER
approved hardening, while current temp_denied=false is expected evidence of the
remaining PUBLIC grant. Fixture count zero means RLS tests are NOT RUN, not passed.

## Future isolated fixture tests — separate schema/test approval required

Prerequisites: reviewed two-company/property fixtures, ENABLE/FORCE RLS, approved
identity verifier, atomic audit path, restricted real runtime test credential and
test-runner error redaction. Ordinary neondb_owner is BYPASSRLS and is NOT a runtime
test identity. Do not temporarily grant runtime to the owner, enable LOGIN, or
create fixture objects under this task. Never use provider-created objects/roles
as disposable fixtures. Do not insert actual resident information.

Each SQL statement below is a future test action, NOT a runnable current script.
Use bound values and disposable synthetic records. Assert actual SQLSTATE and
post-state; do not accept a generic connection failure as an authorization pass.

| ID | Action in separately approved fixture | Required pass / failure condition |
| --- | --- | --- |
| H01 | Connect with inactive unitrally_runtime as login identity | Server rejects login; do not provision a password to run this test now |
| H02 | Later runtime session: SET ROLE neondb_owner / neon_superuser / pg_read_all_data | SQLSTATE 42501 each; session/current user and permissions unchanged |
| H03 | Runtime CREATE SCHEMA, CREATE FUNCTION in public, CREATE TEMP TABLE | SQLSTATE 42501 each, zero created objects; use separate transactions |
| H04 | SELECT/INSERT/UPDATE/DELETE/TRUNCATE on ungranted synthetic table | 42501; no data/count/audit change. Include column SELECT grants and sequences |
| H05 | EXECUTE a new ungranted application SECURITY DEFINER helper | 42501, helper has fixed trusted search path and no PUBLIC EXECUTE; no side effect |
| H06 | Migration creator creates synthetic function/type/table after hardening | PUBLIC/runtime absent from effective global+schema defaults; runtime reads/execution deny until explicit grant |
| H07 | Same fixture created by a NEW unreviewed migration role | Migration gate rejects creator; no claim old creator defaults protect new role |
| H08 | Valid company A/property A1 context reads explicitly granted A1 record | Exactly allowed rows; proves working session/RLS path before negatives |
| H09 | Same context selects guessed A2 or company B identifiers | Zero forbidden rows; unauthorized domain request denied, no existence detail |
| H10 | Insert/update changes company_id or parent to foreign scope | 42501 RLS WITH CHECK or tenant-consistent FK denial; no partial mutation/audit |
| H11 | Raw SET/set_config actor/company, missing/altered/expired signature | No authorized identity/rows; changing carrier does not authorize |
| H12 | SET row_security=off followed by tenant-table SELECT | Never exposes rows; expect 42501 when RLS would filter, not silent bypass |
| H13 | Try ALTER TABLE DISABLE ROW LEVEL SECURITY, replace verifier, read keys/Auth or edit grants | 42501; RLS/helper/key/role/audit state unchanged |
| H14 | Replay signed envelope on new transaction/backend, reuse pool after rollback | Denied until a fresh independently verified context is bound; no actor leakage |
| H15 | Revoke session/membership/property grant while action waits on authority lock | Later-ordered action denies; earlier action finishes before revoker commit; audit remains atomic |
| H16 | Fail mandatory audit write in an authorized domain mutation | Entire mutation rolls back; no partial data or unaudited success |
| H17 | Before/after hardening compare exact cloud_admin defaults and managed role/membership/ACL rows | Identical provider defaults/roles/explicit grants and effective privileges; only reviewed PUBLIC TEMP/runtime/app-default changes |
| H18 | Run corrected hardening twice on the approved still-empty target | Same postconditions; exact provider baseline preserved; unexpected creator/provider drift aborts rather than repairs |

TRUNCATE, REFERENCES, table ownership, BYPASSRLS and SECURITY DEFINER can circumvent
row-policy expectations; never grant these capabilities just to make a test pass.
System catalog visibility is not the same as customer-data access. FK/unique errors
may disclose existence; domain errors need safe mapping in later implementation.

## Recovery tests, also deferred

Inject failure before COMMIT on an isolated authorized fixture; confirm exact ACL
rollback including provider defaults. Simulate unknown commit outcome and require
fresh read-only reconciliation rather than automatic retry. No DROP OWNED,
CASCADE, reset or provider default modification. Rollback inverse SQL needs exact
pre-change ACL capture and independent authorization.
