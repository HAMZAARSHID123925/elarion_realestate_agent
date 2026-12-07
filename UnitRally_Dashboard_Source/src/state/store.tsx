import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { toast } from 'sonner';
import { approvals as approvalSeed, auditSeed, leads as leadSeed, tickets as ticketSeed, manager,
  type Lead, type LeadStage, type Ticket, type TicketStage } from '@/data/mock';
import { storage } from '@/lib/utils';

type Decision = 'ok' | 'no';
export interface AuditRow { id: string; action: string; where: string; by: string; time: string; result: 'approved' | 'rejected'; note?: string }

interface Store {
  dark: boolean; toggleDark: () => void;
  decisions: Record<string, Decision | undefined>;
  decide: (id: string, d: Decision, note?: string) => void;
  undo: (id: string) => void;
  pendingCount: number;
  emergencyActive: boolean;
  audit: AuditRow[];
  tickets: Ticket[]; moveTicket: (id: string, stage: TicketStage) => void;
  leads: Lead[]; moveLead: (id: string, stage: LeadStage) => void;
  askOpen: boolean; setAskOpen: (v: boolean) => void;
  soundOn: boolean; setSoundOn: (v: boolean) => void;
  taken: Record<string, boolean>; toggleTake: (id: string) => void;
}

const Ctx = createContext<Store | null>(null);

export function StoreProvider({ children }: { children: ReactNode }) {
  const [dark, setDark] = useState(() => storage.get('ur_dark', false));
  const [decisions, setDecisions] = useState<Record<string, Decision | undefined>>({});
  const [audit, setAudit] = useState<AuditRow[]>(auditSeed);
  const [tickets, setTickets] = useState(ticketSeed);
  const [leads, setLeads] = useState(leadSeed);
  const [askOpen, setAskOpen] = useState(false);
  const [soundOn, setSoundOnState] = useState(() => storage.get('ur_sound', true));
  const [taken, setTaken] = useState<Record<string, boolean>>({});

  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark);
    storage.set('ur_dark', dark);
  }, [dark]);

  const toggleDark = useCallback(() => setDark((d) => !d), []);
  const setSoundOn = useCallback((v: boolean) => { setSoundOnState(v); storage.set('ur_sound', v); }, []);

  const decide = useCallback((id: string, d: Decision, note?: string) => {
    const a = approvalSeed.find((x) => x.id === id);
    if (!a) return;
    setDecisions((s) => ({ ...s, [id]: d }));
    setAudit((rows) => [{
      id: `au-${id}-${Date.now()}`, action: `${d === 'ok' ? a.ok : a.no}: ${a.title}${a.amount ? ` ($${a.amount})` : ''}`,
      where: a.where, by: manager.name, time: 'Just now', result: d === 'ok' ? 'approved' : 'rejected', note,
    }, ...rows]);
    // keep the maintenance board in sync with approval decisions
    if (id === 'ap-1' || id === 'ap-2') {
      const tid = id === 'ap-1' ? 'MT-408' : 'MT-405';
      setTickets((ts) => ts.map((t) => (t.id === tid ? { ...t, stage: d === 'ok' ? 'Scheduled' : 'Vendor matched', note: d === 'ok' ? 'Vendor on the way' : 'Finding another vendor' } : t)));
    }
  }, []);

  const undo = useCallback((id: string) => {
    setDecisions((s) => ({ ...s, [id]: undefined }));
    setAudit((rows) => rows.filter((r) => !r.id.startsWith(`au-${id}-`)));
    if (id === 'ap-1' || id === 'ap-2') {
      const tid = id === 'ap-1' ? 'MT-408' : 'MT-405';
      setTickets((ts) => ts.map((t) => (t.id === tid ? { ...t, stage: 'Waiting approval', note: undefined } : t)));
    }
  }, []);

  const moveTicket = useCallback((id: string, stage: TicketStage) => {
    setTickets((ts) => ts.map((t) => (t.id === id ? { ...t, stage } : t)));
    toast.success(`${id} moved to ${stage}`);
  }, []);
  const moveLead = useCallback((id: string, stage: LeadStage) => {
    setLeads((ls) => ls.map((l) => (l.id === id ? { ...l, stage } : l)));
    const l = leadSeed.find((x) => x.id === id);
    toast.success(`${l?.name ?? 'Lead'} moved to ${stage}`);
  }, []);
  const toggleTake = useCallback((id: string) => setTaken((t) => ({ ...t, [id]: !t[id] })), []);

  const pendingCount = approvalSeed.filter((a) => !decisions[a.id]).length;
  const emergencyActive = !decisions['ap-1'];

  const value = useMemo<Store>(() => ({
    dark, toggleDark, decisions, decide, undo, pendingCount, emergencyActive, audit,
    tickets, moveTicket, leads, moveLead, askOpen, setAskOpen, soundOn, setSoundOn, taken, toggleTake,
  }), [dark, toggleDark, decisions, decide, undo, pendingCount, emergencyActive, audit, tickets, moveTicket, leads, moveLead, askOpen, soundOn, setSoundOn, taken, toggleTake]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useStore() {
  const v = useContext(Ctx);
  if (!v) throw new Error('useStore must be used inside StoreProvider');
  return v;
}
