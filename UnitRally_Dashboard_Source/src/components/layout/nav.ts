import {
  Activity, BarChart3, BookOpen, Building2, CheckCircle2, HardHat, KeyRound, LayoutDashboard, MessagesSquare, Settings, Wrench, Zap, BellRing,
  type LucideIcon,
} from 'lucide-react';

export interface NavItem { to: string; label: string; icon: LucideIcon; badge?: 'live' | 'approvals'; short?: string }
export interface NavGroup { label: string; items: NavItem[] }

export const nav: NavGroup[] = [
  { label: 'Operate', items: [
    { to: '/', label: 'Overview', icon: LayoutDashboard },
    { to: '/live', label: 'Live calls', icon: Activity, badge: 'live' },
    { to: '/approvals', label: 'Approvals', icon: CheckCircle2, badge: 'approvals' },
    { to: '/conversations', label: 'Conversations', icon: MessagesSquare, short: 'Inbox' },
  ] },
  { label: 'Workflows', items: [
    { to: '/maintenance', label: 'Maintenance', icon: Wrench },
    { to: '/rent', label: 'Rent reminders', icon: BellRing, short: 'Rent' },
    { to: '/leasing', label: 'Leasing', icon: KeyRound },
  ] },
  { label: 'Portfolio', items: [
    { to: '/properties', label: 'Properties', icon: Building2 },
    { to: '/vendors', label: 'Vendors', icon: HardHat },
    { to: '/reports', label: 'Reports', icon: BarChart3 },
  ] },
  { label: 'Setup', items: [
    { to: '/automations', label: 'Automations', icon: Zap },
    { to: '/knowledge', label: 'Knowledge base', icon: BookOpen, short: 'Knowledge' },
    { to: '/settings', label: 'Settings', icon: Settings },
  ] },
];

export const allItems = nav.flatMap((g) => g.items);
export const mobileTabs = ['/', '/conversations', '/approvals', '/properties'];
