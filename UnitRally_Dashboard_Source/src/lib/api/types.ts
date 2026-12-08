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
  /** UNASSIGNED | ASSIGNED | DISPATCHED | NEEDS_MANUAL_ASSIGNMENT */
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
