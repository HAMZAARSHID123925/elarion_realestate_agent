// Response shapes mirrored from langgraph_agent/app/api/schemas.py.

/** GET /api/v1/dashboard/metrics */
export type DashboardMetrics = {
  total_properties: number;
  total_tenants: number;
  active_leases: number;
  open_maintenance_tickets: number;
  open_escalations: number;
  outstanding_rent: number;
};

/** GET /api/v1/dashboard/overview */
export type OverviewDashboard = {
  stats: {
    conversations?: number;
    ai_resolved?: number;
    human_escalations?: number;
    automation_rate?: number;
    avg_response_time_seconds?: number;
    [key: string]: unknown;
  };
  needs_attention: {
    id: string;
    severity: string;
    title: string;
    workflow: string;
    action_label: string;
  }[];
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
