# Elarion Building Management Platform — Design System

**Document ID:** EBMP-DS-001
**Version:** 0.2 (Phase 1 token and English-first baseline confirmed)
**Date:** 27 October 2026
**Owner:** Elarion / Product Engineering
**Repository path:** `docs/00-master/DESIGN_SYSTEM.md`
**Applies to:** Staff-facing Building Management application (desktop and mobile)
**Related documents:** `MASTER_SDD.md`, `SYSTEM_ARCHITECTURE.md`, `DATABASE_ERD.md`, `ROLES_PERMISSIONS.md`

> **Authority and scope.** This is the implementation design specification for an **occupied-building management** platform. Apartment developer sales, booking files, sales installments, sale allocation, transfer and merge-file workflows are permanently excluded. Founder DL-P1-016 confirms existing tokens and English-first UI as the P1 baseline; Urdu localization is outside P1. This does not approve an unrelated corporate redesign, final wordmark or unspecified business policy. Follow AGENTS precedence and the Decision Log.

---

## 1. Objective

Create one consistent, efficient web interface for company administrators, building managers, accounts/collections staff, and maintenance supervisors. Workers/vendors may initially use controlled WhatsApp flows rather than a full employee portal.

**Design goals**
1. **Operational clarity:** surface tasks requiring attention before decorative analytics.
2. **Consistency:** the same terminology, status badges, forms, and table patterns in every module.
3. **Traceability:** every financial or operational status links to its underlying record and history.
4. **Permission awareness:** render permitted tools only, while server-side authorization remains the security boundary.
5. **Pakistan-local usability:** PKR amounts, explicit dates, useful mobile layouts, and long names/building identifiers.
6. **Accessible interaction:** keyboard use, readable contrast, visible error feedback, and non-color-only statuses.

## 2. Product information architecture

### 2.1 Shared application shell

- **Top bar:** active company/property context, global search (subject to permission), notifications, account menu.
- **Left sidebar (desktop):** Dashboard, Properties & Units, Residents & Occupancy, Billing & Collections, Maintenance, Staff & Vendors, Complaints, Furnished Inventory & Handover, Parking & Leases, Expenses & Finance, Reports, Administration.
- **Primary property selector:** `All permitted properties` (only when authorized) or a single permitted building; persist only a valid scoped selection.
- **P1 hierarchy:** company → building → optional real block → mandatory floor → unit. Floors directly belong to buildings; no default/artificial block. Unit identifiers are unique building-wide across blocks/floors among non-archived records. Delegated manager team actions show only the explicitly delegated building and allowed roles; no company-admin or delegation-widening controls.
- **Breadcrumbs:** use on detail/form pages; always offer a path back to the parent list.
- **Action center:** actionable overdue items, verifications, assignments, approvals, and AI escalations.
- **Footer / utility area:** help, current environment (in non-production builds), and product version where useful.

Sidebar is generated from effective permissions; do not show empty restricted groups. All modules share the same shell; there are **not** separate websites for each dashboard.

### 2.2 Dashboard views

| View | Primary audience | First-screen content | Main destinations |
|---|---|---|---|
| Executive Overview | Company Super Admin / Owner | Portfolio units, occupancy, verified collections, dues, maintenance alerts, approvals | Permitted operational lists and reports |
| Property Operations | Property / Building Manager | Assigned building occupancy, move-ins/outs, complaints, handovers, bills, ticket exceptions | Units, residents, complaints, occupancy |
| Finance & Collections | Accounts / Collections | Bills issued, verified receipts, unpaid/overdue charges, receipt verifications, expense approvals | Invoices, receipts, expenses, authorized ledger views |
| Maintenance Control | Maintenance Supervisor | Ticket queue, urgent/overdue issues, acknowledgement gaps, worker availability, AI escalations | Tickets, assignments, staff/vendors, conversations |
| Worker Tasks (optional) | Assigned maintenance worker | Only own assigned/accepted/in-progress jobs | Job detail, acknowledgement, evidence upload |
| Elarion Platform Admin (separate internal area) | Platform operations | Customer tenant setup, subscriptions/integration health, support metadata | Platform administration; **no default customer-data access** |

**Dashboard rules:** KPIs are not static graphics; each actionable KPI links to a list with matching filters. Show source/as-of timestamp for delayed reports. Distinguish `0`, `— not available`, and loading states. Do not expose another company's or unauthorized building's aggregate in charts.

## 3. Visual foundations (confirmed Phase 1 tokens)

### 3.1 Color palette

The existing palette is the confirmed P1 local-product UI baseline (DL-P1-016). It does not redefine the UnitRally international marketing palette or Elarion corporate branding.

| Token | Light value | Intended use |
|---|---|---|
| `--background` | `#FAFBF8` | App canvas, soft off-white |
| `--surface` | `#FFFFFF` | Cards, forms, tables |
| `--surface-muted` | `#F1F5F2` | Secondary blocks, hover wash |
| `--foreground` | `#172522` | Main text |
| `--muted-foreground` | `#5E706A` | Supporting labels |
| `--primary` | `#087E76` | Main actions, active navigation |
| `--primary-foreground` | `#FFFFFF` | On-primary text |
| `--border` | `#DCE5E0` | Dividers and control outlines |
| `--focus` | `#096F69` | Keyboard focus outline |
| `--success` | `#206B46` | Verified, resolved, completed |
| `--warning` | `#9C5B12` | Needs attention, pending |
| `--danger` | `#B42318` | Destructive/overdue/failed |
| `--info` | `#235A91` | Informational/assigned |

Use subtle tinted backgrounds with readable text for statuses. Maintain consistent semantic meaning across modules; avoid using red for routine occupancy or green for a payment that is merely *submitted*.

**Dark mode:** out of first MVP scope unless explicitly approved; define tokens semantically so it can be added without rewriting components.

### 3.2 Typography

- Default: `Inter` or a comparably legible system sans-serif; keep font selection configurable. Ensure fallback glyph coverage for PKR/Urdu if Urdu UI is enabled later.
- Base text: `14–16px`; data tables generally `14px`; helpful captions `12–13px`.
- Page titles: `24–28px`, semibold; section headers: `17–20px`, semibold.
- Monospaced/tabular numbers for KPIs, receipt numbers, unit IDs and ledger-style columns.
- Prefer plain-language labels: “Unpaid bills”, “Awaiting verification”, “Assigned technician”; use internal codes only as supporting metadata.

### 3.3 Spacing, shape and elevation

- Use a 4px spacing scale (`4, 8, 12, 16, 24, 32`).
- Cards: 12px radius, 1px subtle border, minimal/no shadow.
- Buttons/inputs: 8px radius; minimum recommended interactive height 40px (44px on touch-heavy views).
- Page content max-width: approximately 1440px for dense operational screens; allow full-width tables when necessary.
- Restrained iconography: Lucide icons; pair icons with descriptive text for major actions.

## 4. Responsive layout

| Viewport | Layout | Specific treatment |
|---|---|---|
| Desktop `>= 1200px` | Persistent sidebar + content | 3–4 KPI cards per row; table-first work queues |
| Tablet `768–1199px` | Collapsible sidebar | 2–3 KPI cards; reduced optional table columns |
| Mobile `< 768px` | Drawer/bottom-accessible menu as appropriate | 1–2 KPI cards; stack filters; tables become scrollable or record cards |

**Never hide necessary payment, approval, or ticket actions behind hover only.** Mobile is mandatory for manager escalation, ticket approval, and worker workflows; complex bookkeeping entry can remain desktop-first while still functioning on narrow screens.

## 5. Page templates

### 5.1 Overview / dashboard

`Page title + property/date filters` → `KPI grid` → `priority action queue` → `primary operational charts/tables` → `recent activity`.

- Keep action queue above analytics when work is pending.
- Show definitions/tooltips for financial or rate-based KPIs.
- An action-only alert must show its source record and required user action.

### 5.2 Listing page

`Title + authorized Create button` → `Search + filters` → `Results count` → `table/cards` → `pagination`.

All lists should support relevant building, status, date and owner/assignee filters (subject to access). Prefer server-side filtering/pagination for large data sets. Never rely on client filters to enforce tenant isolation.

### 5.3 Detail page

`Record identifier + status + primary actions` → `summary` → `tabs (details, related records, history, attachments)`.

Show audit timestamps and significant status transitions; never silently overwrite signed handover or posted financial records.

### 5.4 Create/edit form

- Clearly distinguish required/optional fields.
- Group fields into meaningful sections, not one intimidating long column.
- Autofill from authorized linked records; allow edits only where policy permits.
- Use field-level validation and a clear submission-level error summary.
- Block double-submit; show saving, saved, and unsuccessful states.
- Destructive or consequential changes require explicit review/confirmation and, where policy demands, approval.

## 6. Component library

| Component | Standard behavior |
|---|---|
| `AppShell` | Shared sidebar, top bar, scope selector, content outlet |
| `PageHeader` | Title, description, breadcrumbs, scoped actions |
| `PropertySelector` | Only authorized properties; explicit `All` handling |
| `KpiCard` | Label, value, period, status, click-through filter, freshness state |
| `StatusBadge` | Semantic label + readable icon/text, consistent per workflow |
| `DataTable` | Search, filters, sort, pagination, row actions, responsive adaptation |
| `FilterBar` | Draft/active filters, clear/reset, shareable URL where safe |
| `DetailDrawer/Modal` | Contextual read/quick edit; deep workflows use dedicated pages |
| `ConfirmDialog` | Show impact, approval requirement, reason input when needed |
| `FileUploader` | File-type/size validation, upload progress, restricted access |
| `ActivityTimeline` | Append-only visible event history (permission filtered) |
| `EmptyState` | Explain no data vs no permission vs no matching filters |
| `ErrorState` | Human-readable problem, retry when safe, correlation ID if available |
| `LoadingState` | Skeleton or contained spinner; never show fabricated zeros |
| `NotificationCenter` | Actionable alerts, accessible read/unread states |

Use shadcn/ui + Tailwind patterns as a starting point, but own and review generated code in the repository. Centralize token definitions and shared variants.

## 7. Forms and data presentation

### 7.1 Input types

- **Person:** display name, optional CNIC where business justified, phone/WhatsApp verification state; mask sensitive values by role.
- **Property:** building → optional real block → mandatory floor → unit; a blockless floor is created directly in the building. Dependent selectors reset on parent change. Never create a default block or allow a floorless unit.
- **Money:** PKR prefix/label, controlled decimal handling, formatted display, numeric persistence (never floating-point binary financial arithmetic).
- **Date/time:** display explicit dates, store timestamps consistently; project’s business timezone should be configurable, default proposed `Asia/Karachi`.
- **Status:** select only allowed state transitions; server validates transition even when UI disables it.
- **Attachments:** photos/PDFs with progress, preview, and permission-scoped downloads.

### 7.2 Tables and amounts

- Right-align financial amounts and counts; left-align names and issue summaries.
- Display currency as `PKR 12,500` (no ambiguous naked number).
- Separate `Issued`, `Submitted payment proof`, `Verified collected`, and `Outstanding` clearly.
- Show empty states, total row counts, and filters; avoid fake infinite scrolling for audit/finance screens.
- Support exports only for authorized users; exported data must honor the same scope and redaction.

## 8. Workflow-specific UI standards

### 8.1 Units / occupancy

- Unit has independent *availability/occupancy, ownership relationship and maintenance condition* as needed. Do not use a single status to encode multiple business concepts.
- Unit detail tabs: Overview, Owner/Resident Relations, Occupancy History, Bills, Tickets, Inventory, Documents (as permitted).
- Move-in wizard: verify unit → link person → assign payer rules → register occupancy dates → contact verification → inventory handover if needed.
- Move-out wizard: inspection → dues review → approvals → effective checkout → status update. Never auto-deduct inventory damage from deposit.

### 8.2 Billing / collections

- Collection KPI includes **verified** receipts only.
- Bills list: period, unit, responsible payer, amount, due date, paid amount, outstanding, status.
- Receipt verification screen: source bill(s), submitted proof, exact amount, transaction reference, verified-by, recorded timestamps.
- Use explicit review/approval before posting or voiding. No silent edit of posted accounting records.
- Financial totals must be derived from canonical posted records, not copied into independently editable dashboard counters.

### 8.3 Maintenance / AI

- Ticket status progression is explicit: `open → assigned → accepted → in_progress → resolved → closed`, with controlled exceptions such as cancellation/reopen.
- Ticket detail shows request content, verified unit, priority, assignee, acknowledgement timer, evidence, conversation and escalation history.
- Differentiate `AI suggested`, `AI executed under policy`, `Awaiting staff`, and `Human takeover` states.
- Do not invent technician ETAs or imply urgent hazards are autonomously resolved. Flag emergency situations for immediate authorized handling.

### 8.4 Furnished inventory

- Handover item rows show quantity, room, condition, photographs and notes.
- Signed handover is a read-only versioned snapshot; changes require an amendment.
- Checkout uses side-by-side original vs final condition and human review of potential charges.

## 9. Permissions and privacy presentation

- Hide unavailable navigation/action controls based on effective permission, but **never mistake this for enforcement**; server-side authorization and database policies are mandatory.
- Scope selector and record search must never expose names/counts outside permitted company/property boundaries.
- Mask CNIC and sensitive contact fields by default where full value is unnecessary.
- Protect attachment previews and URLs; no publicly accessible permanent links to private records.
- P1 defers attachments and resident-sensitive fields. Later sensitive downloads/preview requests require fresh authorization and private delivery, not exposed reusable bearer links. Archive/restore UI preserves history, permits identifier reuse and shows normalized restore conflicts; active descendants block parent archive.
- Logs may show relevant action metadata but not confidential message bodies or complete identity information indiscriminately.
- Worker UI and WhatsApp links reveal only the minimum information required to service assigned jobs.

## 10. Accessibility and localization

- Target WCAG 2.2 AA where practical; validate color contrast, keyboard focus, descriptive labels, dialogs and screen reader announcements.
- Status always has **text** as well as color; avoid tiny low-contrast KPI labels.
- Do not use placeholder text as the only input label.
- Include visible confirmation for successful actions; errors identify next corrective action.
- Initial interface language: **English-first** (confirmed DL-P1-016). No Urdu localization in P1; ordinary Unicode content entry remains supported.
- Format numbers and time consistently. Local date/time display should specify timezone where ambiguity matters.

## 11. Empty, loading, offline and error states

Every data component must distinguish:

1. **Loading** — request pending; no misleading KPI value.
2. **No records** — entity genuinely has zero records.
3. **No matching filters** — records may exist but filter excludes them.
4. **Not permitted** — action/data not available to current role.
5. **Unavailable/error** — failed to load; retry/recovery information.
6. **Stale** — a timestamp when refresh is asynchronous.

Never show a verified-payment success toast before the server confirms persistence and authorization.

## 12. Visual QA checklist for Codex

For **each** dashboard/feature, Codex must provide evidence for:

- [ ] Uses shared layout, tokens, typography, and components.
- [ ] Desktop and mobile layouts display without horizontal page overflow (except intentional data-table scroll).
- [ ] Sidebar and property selector honor actual permissions.
- [ ] Loading, zero, empty, error and unauthorized states are distinguished.
- [ ] Forms validate required fields and correctly show server errors.
- [ ] Consequential actions require review/approval where specified.
- [ ] KPI links open matching filtered records.
- [ ] Data samples are explicitly marked mock in prototypes; production never uses fabricated operational totals.
- [ ] Tables, receipts and documents correctly format PKR and dates.
- [ ] Keyboard navigation, focus indicators, labels and contrast have been checked.
- [ ] Screenshot/manual QA at representative widths: 375px, 768px, 1280px, 1440px.
- [ ] Relevant unit/integration/E2E tests pass; UI screenshots are reviewed, not only generated.

## 13. Initial screen inventory by phase

| Phase | First screens to produce |
|---|---|
| P1 Foundation | Login/invite acceptance, shared shell, scoped building selector, building/optional real block/mandatory floor/unit screens, bounded delegated team actions, basic Executive and Property overview with active counts |
| P2 Residents | People search/create, owner/resident relationships, occupancy detail, move-in/out, Property Operations view |
| P3 Billing | Charges configuration, monthly bill preview/issue, invoices list/detail, payment proof review, verified receipts, Finance dashboard |
| P4 Maintenance | Tickets list/detail, manual request entry, worker/vendor directory, assignment and escalation settings, Maintenance dashboard |
| P5 WhatsApp AI | Conversation audit, AI executions, human takeover, escalation queue, delivery-status display |
| P6 Expanded operations | Inventory handover/checkout, complaints, parking, leases, expenses, advanced finance/reporting as approved |
| P7 QA/Deployment | Staging/admin diagnostics, release readiness and recovery screens where needed |

Phase ordering reflects the current seven-phase plan. This inventory is design scope, **not** permission to implement features outside an approved phase SDD.

## 14. Decisions awaiting product approval

1. Existing semantic tokens are confirmed for P1; final wordmark/corporate branding outside this baseline remains pending.
2. Font-family final sign-off remains separate; English-first and no Urdu localization in P1 are confirmed. Ordinary Unicode content entry remains supported.
3. Confirm density preference: information-dense accounting tables vs spacious card views.
4. Confirm initial mobile workflows for property managers and field technicians.
5. P1 active-only count formulas, refresh and scope are defined in PHASE_01_FOUNDATION section 9; later dashboard KPI formulas remain a gate before their modules.
6. Confirm whether Elarion Platform Admin interface is required during the first commercial pilot or can remain a controlled setup process.

Use confirmed tokens and English-first P1 scope. Unspecified visual details may follow existing provisional component guidance; do not infer approval of outstanding business/privacy policy. Record material deviations in `docs/02-management/DECISION_LOG.md`.

## 15. Definition of done for Design System v1.0

- P1 palette/tokens and English-first language are confirmed; remaining visual sign-off is explicit, not inferred from token approval.
- Shared application shell and representative `KpiCard`, `DataTable`, `Form`, `StatusBadge`, and `ConfirmDialog` components are implemented.
- At least one representative executive view and one operations list/detail flow pass accessibility/responsive visual review.
- Dashboard scope/permission handling matches `ROLES_PERMISSIONS.md`.
- Token and component changes are documented before expansion across modules.

---

**Change note (v0.2):** Confirmed P1 tokens/language and synchronized optional-block hierarchy, building-wide identifiers, bounded delegation, active-only overview, archive/restore and attachment deferral. Other visual/business choices remain pending where identified.
