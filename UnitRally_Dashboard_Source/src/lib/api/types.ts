// Response shapes mirrored from langgraph_agent/app/api/schemas.py
// and database/dashboard_repository.py. Keep in sync when the backend changes.

/** GET /api/v1/dashboard/metrics */
export type DashboardMetrics = {
  total_properties: number;
  total_tenants: number;
  active_leases: number;
  open_maintenance_tickets: number;
  open_escalations: number;
  outstanding_rent: number;
  outstanding_rent_currency?: string | null;
  outstanding_rent_by_currency?: Record<string, number>;
};

/** One open human_escalations row, as shown in "needs attention". */
export type NeedsAttentionItem = {
  id: string;
  /** CRITICAL | ESCALATION | APPROVAL (free text in the DB) */
  severity: string;
  title: string;
  workflow: string;
  action_label: string;
};

/** GET /api/v1/dashboard/overview */
export type OverviewDashboard = {
  stats: {
    conversations?: number;
    ai_resolved?: number;
    human_escalations?: number;
    /** Percentage, 0–100 */
    automation_rate?: number;
    avg_response_time_seconds?: number;
    [key: string]: unknown;
  };
  needs_attention: NeedsAttentionItem[];
  /** rate is a percentage, 0–100 */
  agent_activity_today: { workflow: string; runs: number; rate: number }[];
  recent_activity: { agent: string; summary: string; time_str: string }[];
  automation_status: { name: string; status: string; badge: string }[];
};

/** GET /api/v1/properties/dashboard */
export type PropertyDashboardCard = {
  property_id: string;
  title: string | null;
  address: string | null;
  city: string | null;
  property_type: string | null;
  price_lakhs: number;
  status: string;
  units_count: number;
  conversations_count: number;
  maintenance_count: number;
  escalations_count: number;
  active_automations: string[];
  created_at: string | null;
};

export type PropertyDashboardResponse = {
  total: number;
  items: PropertyDashboardCard[];
};

/** GET /api/v1/maintenance/tickets (TicketResponse) */
export type MaintenanceTicket = {
  ticket_id: string;
  tenant_id: string | null;
  property_id: string | null;
  unit_id: string | null;
  category: string;
  description: string | null;
  /** low | medium | high | emergency */
  urgency: string | null;
  /** OPEN | IN_PROGRESS | RESOLVED | CLOSED (free text in the DB) */
  status: string;
  vendor_id: string | null;
  /** UNASSIGNED | PENDING_APPROVAL | ASSIGNED | DISPATCHED | NEEDS_MANUAL_ASSIGNMENT */
  assignment_status: string;
  created_at: string | null;
};

/** GET /api/v1/maintenance/tickets/{id} */
export type MaintenanceTicketDetail = MaintenanceTicket & {
  status_history: { log_id: number; ticket_id: string; old_status: string | null; new_status: string; timestamp: string | null }[];
};

/** GET /api/v1/tenants?overdue_only=false */
export type TenantSummary = {
  tenant_id: string;
  tenant_name: string | null;
  property_address: string | null;
  rent_due_date: string | null;
  rent_amount: number;
  payment_status: string | null;
  manual_hold: boolean;
  last_reminder_status: string | null;
};

/** GET /api/v1/dashboard/conversations (items) */
export type ConversationSummary = {
  conversation_id: string;
  tenant_id: string | null;
  property_id: string | null;
  property_name: string | null;
  unit_id: string | null;
  unit_number: string | null;
  contact_name: string;
  /** WhatsApp | Email | Voice | Web (case varies in the DB) */
  channel: string;
  intent: string | null;
  urgency: string | null;
  /** e.g. "AI Resolved", "Escalated", "In Progress" */
  status: string;
  workflow_triggered: string | null;
  human_intervention: string | null;
  is_reviewed: boolean;
  last_message_at: string | null;
  created_at: string | null;
};

export type ConversationsList = { total: number; items: ConversationSummary[]; limit: number; offset: number };

/** GET /api/v1/dashboard/conversations/{id} */
export type ConversationDetail = ConversationSummary & {
  messages: {
    message_id: number;
    /** tenant | ai | system | manager */
    sender_type: string;
    sender_name: string;
    content: string;
    system_event: string | null;
    timestamp: string | null;
  }[];
};

/** A maintenance run paused at human_approval_node (LangGraph interrupt). */
export type MaintenanceApproval = {
  thread_id: string;
  interrupt_id: string;
  channel: string | null;
  requester: string | null;
  message: string;
  ticket_id: string | null;
  unit_id: string | null;
  category: string | null;
  description: string | null;
  urgency: string | null;
  strategy_used: string | null;
  proposed_vendor: { vendor_id?: string; name?: string; phone?: string; category?: string; [k: string]: unknown };
  paused_at: string | null;
};

export type Escalation = {
  escalation_id: number;
  /** null for an unknown sender (migration 014) */
  lease_id: string | null;
  tenant_id: string | null;
  property_id: string | null;
  escalation_reason: string;
  /** CRITICAL | ESCALATION | HIGH ... */
  escalation_priority: string;
  status: string;
  description: string | null;
  assigned_to: string | null;
  manager_action: string | null;
  manager_notes: string | null;
  created_at: string | null;
};

/** GET /api/v1/approvals */
/** A tenant's renewal request waiting for the manager (GET /api/v1/approvals, P4-6). */
export type RenewalApproval = {
  notification_id: number;
  notification_type: string;
  intent: 'YES' | 'NEGOTIATION';
  status: 'PENDING' | 'INFO_REQUESTED' | 'APPROVED' | 'DECLINED' | string;
  title: string | null;
  lease_id: string;
  tenant_id: string;
  tenant_name: string | null;
  property_id: string | null;
  property_address: string | null;
  unit_id: string | null;
  lease_end_date: string | null;
  monthly_rent: number | null;
  currency: string | null;
  tenant_message: string | null;
  messages: { intent?: string; text?: string; channel?: string | null; at?: string; proposed_rent?: number | null }[];
  proposed_rent: number | null;
  requested_term_months: number | null;
  channel: string | null;
  contact: string | null;
  alert_status: string | null;
  decision: string | null;
  manager_note: string | null;
  decided_by: string | null;
  decided_at: string | null;
  tenant_notice_status: string | null;
  tenant_notice_mode: string | null;
  created_at: string | null;
  updated_at: string | null;
};

export type RenewalDecision = 'approve' | 'request_info' | 'decline';

/** POST /api/v1/approvals/renewals/{id}/decision */
export type RenewalDecisionResult = {
  status: string;
  notification_id: number;
  decision: RenewalDecision;
  new_status: string;
  tenant_notified: boolean;
  /** SENT | MOCKED | FAILED | NO_TEMPLATE | BLOCKED | SKIPPED */
  tenant_notification_status: string | null;
  /** text | template | email | none */
  tenant_notification_mode: string | null;
  tenant_notification_error: string | null;
  tenant_message: string | null;
};

export type ApprovalsQueue = {
  maintenance: MaintenanceApproval[];
  renewals: RenewalApproval[];
  escalations: Escalation[];
  total: number;
  /** "maintenance" | "renewals" | "escalations" -> message, when one source failed */
  errors: Record<string, string>;
};

/** POST /api/v1/approvals/maintenance/decision */
export type MaintenanceDecisionResult = {
  status: string;
  decision: 'approve' | 'reject';
  thread_id: string;
  ticket_id: string | null;
  final_response: string | null;
  still_paused: boolean;
  tenant_notified: boolean;
  tenant_notification_status?: string | null;
};

/** GET /api/v1/approvals/audit */
export type ApprovalAuditEntry = {
  log_id: number | null;
  action: string;
  actor: string | null;
  details: string | null;
  timestamp: string | null;
};

/** GET /api/v1/properties/{id} */
export type PropertyDetail = {
  property_id: string;
  title: string | null;
  address: string;
  city: string | null;
  property_type: string | null;
  status: string | null;
  units_count: number | null;
  units: { unit_id: string; property_id: string; unit_number: string; created_at: string | null }[];
};

/** GET /api/v1/leases */
export type Lease = {
  lease_id: string;
  tenant_id: string;
  property_id: string;
  unit_id: string | null;
  lease_start_date: string;
  lease_end_date: string;
  monthly_rent: number;
  /** active | expired | terminated ... */
  status: string;
  created_at: string | null;
};
