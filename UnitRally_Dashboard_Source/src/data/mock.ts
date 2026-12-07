/**
 * Sample data for the UnitRally dashboard.
 * One source of truth so every page shows the same numbers.
 * Replace these exports with calls to the FastAPI backend later (see src/lib/api/client.ts).
 */

export type Channel = 'voice' | 'whatsapp';
export type Department = 'Maintenance' | 'Rent' | 'Leasing' | 'Support';
export type Urgency = 'Emergency' | 'High' | 'Medium' | 'Low';
export type ConvStatus = 'Waiting for approval' | 'Escalated' | 'Resolved by AI' | 'In progress';
export type UnitStatus = 'occupied' | 'maintenance' | 'vacant';
export type Period = 'today' | '7d' | '30d';

export const STAFF_HOURLY_COST = 29; // used for "Estimated savings"

/* ---------------------------------- people ---------------------------------- */

export const manager = { name: 'Rachel Mercer', short: 'Rachel M.', initials: 'RM', role: 'Operations Lead', company: 'Oakwood Management' };

/* -------------------------------- properties -------------------------------- */

export interface Property {
  id: 'oakwood' | 'maple' | 'cedar';
  name: string;
  short: string;
  address: string;
  floors: number;
  perFloor: number;
  manager: string;
  conversations7d: number;
}

export const properties: Property[] = [
  { id: 'oakwood', name: 'Oakwood Towers', short: 'Oakwood', address: '1200 Oak Street, Austin, TX', floors: 6, perFloor: 4, manager: 'Rachel Mercer', conversations7d: 41 },
  { id: 'maple', name: 'Maple Court', short: 'Maple', address: '88 Summit Ave, Austin, TX', floors: 4, perFloor: 4, manager: 'Rachel Mercer', conversations7d: 27 },
  { id: 'cedar', name: 'Cedar Lofts', short: 'Cedar', address: '415 Lakeshore Dr, Round Rock, TX', floors: 5, perFloor: 4, manager: 'Carlos Vega', conversations7d: 33 },
];

export interface UnitEvent { time: string; text: string; kind: 'call' | 'whatsapp' | 'ticket' | 'reminder' | 'lease' }
export interface Unit {
  id: string;           // e.g. oakwood-4B
  property: Property['id'];
  label: string;        // 4B
  floor: number;
  status: UnitStatus;
  resident: string | null;
  beds: number;
  rent: number;
  leaseEnd: string | null;
  activity: string;
  history: UnitEvent[];
}

const firstNames = ['Liam', 'Ava', 'Noah', 'Mia', 'Ethan', 'Zoe', 'Lucas', 'Chloe', 'Mason', 'Isla', 'Logan', 'Aria', 'Owen', 'Leah', 'Caleb', 'Nora', 'Ryan', 'Ella', 'Jack', 'Lily'];
const lastNames = ['Patel', 'Garcia', 'Brooks', 'Nguyen', 'Rossi', 'Okafor', 'Kim', 'Haddad', 'Silva', 'Moreau', 'Fischer', 'Lopez', 'Chen', 'Walsh', 'Ibrahim', 'Novak', 'Reyes', 'Ward', 'Foster', 'Sato'];
const quiet = [
  'Rent reminder acknowledged on WhatsApp · 2 days ago',
  'Asked about guest parking rules · yesterday',
  'Booked the rooftop lounge · 3 days ago',
  'Package room question answered · today',
  'No contact this week',
  'Renewal offer sent · 5 days ago',
  'Asked for pet policy details · 4 days ago',
];

interface Special { status: UnitStatus; resident: string | null; activity: string; history?: UnitEvent[] }
const specials: Record<string, Special> = {
  'oakwood-4B': {
    status: 'maintenance', resident: 'Elena Vance', activity: 'On a live voice call now: kitchen pipe leak. RapidFlow Plumbing matched, waiting for your OK.',
    history: [
      { time: '2 min ago', text: 'Voice call: reported a kitchen pipe leak (emergency)', kind: 'call' },
      { time: '2 min ago', text: 'Ticket #MT-408 created, RapidFlow Plumbing matched ($320)', kind: 'ticket' },
      { time: '12 days ago', text: 'Rent reminder acknowledged on WhatsApp', kind: 'reminder' },
    ],
  },
  'oakwood-6C': { status: 'occupied', resident: 'David Kim', activity: 'Asked for a manager callback about the renewal fee.', history: [
    { time: '34 min ago', text: 'WhatsApp: asked to speak with a manager about the renewal fee', kind: 'whatsapp' },
    { time: '1 week ago', text: 'Renewal offer sent', kind: 'lease' },
  ] },
  'oakwood-6A': { status: 'occupied', resident: 'Liam Patel', activity: 'Promised to pay December rent on Dec 7.' },
  'oakwood-2C': { status: 'vacant', resident: null, activity: 'Viewing booked: Owen Scott, Sat 2:30 PM.' },
  'maple-5D': { status: 'occupied', resident: 'Marcus Thorne', activity: 'Asked to split December rent into two payments.' },
  'maple-1C': { status: 'maintenance', resident: 'Grace Lin', activity: 'Smart-lock battery swap scheduled today 2 PM (KeyFast).' },
  'maple-3B': { status: 'maintenance', resident: 'Tom Becker', activity: 'Patio screen-door latch reported 18 min ago.' },
  'maple-2B': { status: 'occupied', resident: 'Nina Gomez', activity: 'No reply to the rent reminder yet.' },
  'maple-4D': { status: 'vacant', resident: null, activity: 'Listed. 2 leasing inquiries this week.' },
  'cedar-2A': { status: 'maintenance', resident: 'Sofia Alvarez', activity: 'HVAC compressor quote $680 (CoolAir) waiting for approval.' },
  'cedar-5B': { status: 'vacant', resident: null, activity: 'Viewing booked: Priya Nair, Sat 11:00 AM.' },
  'cedar-4A': { status: 'occupied', resident: 'Jordan Lee', activity: 'Disputed a late fee on a voice call.' },
  'cedar-3B': { status: 'occupied', resident: 'Hana Ito', activity: 'After-hours lockout resolved by KeyFast (8h ago).' },
};

const rentFor = (beds: number, floor: number) => 1450 + beds * 450 + floor * 25;

export const units: Unit[] = properties.flatMap((p, pi) => {
  const list: Unit[] = [];
  for (let f = 1; f <= p.floors; f++) {
    for (let u = 0; u < p.perFloor; u++) {
      const label = `${f}${'ABCD'[u]}`;
      const id = `${p.id}-${label}`;
      const seed = pi * 37 + f * 7 + u * 3;
      const beds = (u % 2) + 1;
      const sp = specials[id];
      const resident = sp ? sp.resident : `${firstNames[seed % 20][0]}. ${lastNames[(seed * 3) % 20]}`;
      const status = sp ? sp.status : 'occupied';
      list.push({
        id, property: p.id, label, floor: f, status, resident, beds,
        rent: rentFor(beds, f),
        leaseEnd: status === 'vacant' ? null : ['Mar 2027', 'Jun 2027', 'Aug 2027', 'Nov 2027'][seed % 4],
        activity: sp ? sp.activity : quiet[seed % quiet.length],
        history: sp?.history ?? [
          { time: '2 days ago', text: quiet[seed % quiet.length].split(' · ')[0], kind: 'whatsapp' },
          { time: '3 weeks ago', text: 'Rent reminder acknowledged', kind: 'reminder' },
        ],
      });
    }
  }
  return list;
});

export const unitsOf = (pid: Property['id']) => units.filter((u) => u.property === pid);
export const findUnit = (pid: Property['id'], label: string) => units.find((u) => u.id === `${pid}-${label}`);

/* ----------------------------------- KPIs ----------------------------------- */

export interface KpiSet { convos: number; missed: number; hours: number; automation: number; deltaConvos: string; deltaMissed: string; trend: number[] }
export const kpis: Record<Period, KpiSet> = {
  today: { convos: 142, missed: 29, hours: 18.5, automation: 94, deltaConvos: '+18% vs yesterday', deltaMissed: 'All answered in < 3 s', trend: [6, 9, 7, 12, 10, 15, 13, 18] },
  '7d': { convos: 964, missed: 188, hours: 124, automation: 93, deltaConvos: '+22% vs last week', deltaMissed: '61% came after hours', trend: [118, 131, 126, 142, 137, 151, 159] },
  '30d': { convos: 4120, missed: 792, hours: 512.5, automation: 94, deltaConvos: '+31% vs last month', deltaMissed: '64% came after hours', trend: [820, 905, 980, 1015, 1090, 1140] },
};
export const savingsOf = (hours: number) => Math.round(hours * STAFF_HOURLY_COST);

/* -------------------------------- live calls -------------------------------- */

export interface Line { from: 'ai' | 'person'; text: string }
export interface LiveCall {
  id: string; name: string; first: string; where: string; channel: Channel; intent: string; department: Department;
  confidence: number; startSec: number; status: string; lines: Line[];
}
export const liveCalls: LiveCall[] = [
  {
    id: 'live-1', name: 'Elena Vance', first: 'Elena', where: 'Oakwood Towers · 4B', channel: 'voice', department: 'Maintenance',
    intent: 'Emergency plumbing', confidence: 96, startSec: 134, status: 'Drafting a vendor dispatch for your OK',
    lines: [
      { from: 'person', text: 'Water is leaking fast from under the kitchen sink in 4B!' },
      { from: 'ai', text: 'I’m sorry, Elena. Please turn the small silver valve under the sink clockwise. I’ll stay on the line.' },
      { from: 'person', text: 'Okay… it’s off now. The floor is still wet.' },
      { from: 'ai', text: 'Thank you. I’ve logged this as an emergency (ticket #MT-408) and RapidFlow Plumbing can be there in 25 minutes.' },
      { from: 'ai', text: 'I’ve sent it to Rachel for a quick approval. You’ll get a text the moment it’s confirmed.' },
    ],
  },
  {
    id: 'live-2', name: 'Marcus Thorne', first: 'Marcus', where: 'Maple Court · 5D', channel: 'whatsapp', department: 'Rent',
    intent: 'Rent payment plan', confidence: 92, startSec: 68, status: 'Waiting for your approval on a split payment',
    lines: [
      { from: 'person', text: 'Hey, can I split December rent? Half today and half on the 18th?' },
      { from: 'ai', text: 'I can request that for you. That would be $950 today and $950 on Dec 18. Does that work?' },
      { from: 'person', text: 'Yes, perfect.' },
      { from: 'ai', text: 'Done. I’ve sent the request to your manager and will message you as soon as it’s approved.' },
    ],
  },
  {
    id: 'live-3', name: 'Priya Nair', first: 'Priya', where: 'Cedar Lofts · new lead', channel: 'voice', department: 'Leasing',
    intent: 'Leasing viewing', confidence: 98, startSec: 42, status: 'Confirming a Saturday 11:00 AM viewing',
    lines: [
      { from: 'person', text: 'Hi! Is the two-bed loft on the 5th floor still available?' },
      { from: 'ai', text: 'Yes, Cedar Lofts 5B is available from January 1st. Would you like to see it this weekend?' },
      { from: 'person', text: 'Saturday morning would be great.' },
      { from: 'ai', text: 'I have 11:00 AM or 11:30 AM on Saturday. Which suits you?' },
      { from: 'person', text: '11 please.' },
      { from: 'ai', text: 'Booked! I’ve texted you the address and parking details.' },
    ],
  },
];

export const recentCalls = [
  { id: 'r1', name: 'Hana Ito', where: 'Cedar Lofts · 3B', channel: 'voice' as Channel, outcome: 'Lockout resolved, KeyFast dispatched', time: '11:42 PM', duration: '3:12', resolved: true },
  { id: 'r2', name: 'Owen Scott', where: 'Oakwood · lead', channel: 'whatsapp' as Channel, outcome: 'Viewing booked Sat 2:30 PM', time: '10:15 PM', duration: '—', resolved: true },
  { id: 'r3', name: 'Jordan Lee', where: 'Cedar Lofts · 4A', channel: 'voice' as Channel, outcome: 'Late-fee dispute, sent to manager', time: '8:03 AM', duration: '4:40', resolved: false },
  { id: 'r4', name: 'Tom Becker', where: 'Maple Court · 3B', channel: 'whatsapp' as Channel, outcome: 'Screen-door latch ticket created', time: '9:20 AM', duration: '—', resolved: true },
  { id: 'r5', name: 'Grace Lin', where: 'Maple Court · 1C', channel: 'voice' as Channel, outcome: 'Smart-lock battery job scheduled', time: '7:55 AM', duration: '2:05', resolved: true },
];

/* --------------------------------- approvals -------------------------------- */

export type ApprovalKind = 'emergency' | 'quote' | 'payment' | 'human';
export interface Approval {
  id: string; kind: ApprovalKind; tag: string; title: string; where: string; detail: string; age: string;
  ok: string; no: string; okDone: string; noDone: string; amount?: number; conversationId: string;
}
export const approvals: Approval[] = [
  { id: 'ap-1', kind: 'emergency', tag: 'Emergency', title: 'Emergency plumber dispatch', where: 'Oakwood Towers · 4B', detail: 'Elena Vance · RapidFlow Plumbing · 25 min ETA', amount: 320, age: '2m ago',
    ok: 'Approve dispatch', no: 'Reject', okDone: 'Approved. Plumber and resident notified.', noDone: 'Rejected. AI is finding another vendor.', conversationId: 'c-1' },
  { id: 'ap-2', kind: 'quote', tag: 'Over $500 limit', title: 'HVAC compressor replacement', where: 'Cedar Lofts · 2A', detail: 'Sofia Alvarez · CoolAir Services', amount: 680, age: '14m ago',
    ok: 'Approve quote', no: 'Get 2nd quote', okDone: 'Approved. CoolAir booked for 2:00 PM.', noDone: 'AI is requesting a second quote.', conversationId: 'c-5' },
  { id: 'ap-3', kind: 'payment', tag: 'Payment plan', title: 'Split December rent', where: 'Maple Court · 5D', detail: 'Marcus Thorne · $950 now, $950 on Dec 18', amount: 1900, age: '22m ago',
    ok: 'Approve plan', no: 'Decline', okDone: 'Approved. Marcus was told on WhatsApp.', noDone: 'Declined. AI sent the policy message.', conversationId: 'c-2' },
  { id: 'ap-4', kind: 'human', tag: 'Asked for a person', title: 'Renewal fee question', where: 'Oakwood Towers · 6C', detail: 'David Kim wants a manager callback', age: '34m ago',
    ok: 'Assign to me', no: 'Let AI reply', okDone: 'Assigned to you. Callback queued.', noDone: 'AI will reply with the renewal policy.', conversationId: 'c-4' },
];

export const auditSeed = [
  { id: 'au-1', action: 'Approved smart-lock battery swap ($85)', where: 'Maple Court · 1C', by: 'Rachel Mercer', time: 'Today, 8:42 AM', result: 'approved' as const },
  { id: 'au-2', action: 'Approved after-hours lockout locksmith ($190)', where: 'Cedar Lofts · 3B', by: 'Rachel Mercer', time: 'Yesterday, 11:18 PM', result: 'approved' as const },
  { id: 'au-3', action: 'Rejected non-preferred vendor quote ($920)', where: 'Oakwood Towers · 1A', by: 'Rachel Mercer', time: 'Yesterday, 4:05 PM', result: 'rejected' as const },
  { id: 'au-4', action: 'Approved payment plan (2 × $875)', where: 'Cedar Lofts · 1D', by: 'Carlos Vega', time: 'Dec 2, 10:30 AM', result: 'approved' as const },
];

/* ------------------------------- conversations ------------------------------ */

export interface Conversation {
  id: string; name: string; where: string; channel: Channel; department: Department; urgency: Urgency; status: ConvStatus;
  preview: string; time: string; intent: string; ticket?: string; summary: string; duration?: string;
  step: number; // current workflow step (1-based)
  lines: (Line & { at: string })[];
}

export const workflows: Record<Department, string[]> = {
  Maintenance: ['Receptionist', 'Issue collected', 'Priority set', 'Validated', 'Escalation check', 'Request built', 'Ticket created', 'Vendor matched', 'Human OK', 'Vendor assigned', 'Resident updated'],
  Rent: ['Reminder sent', 'Reply understood', 'Ledger checked', 'Request built', 'Human OK', 'Resident updated'],
  Leasing: ['Inquiry received', 'Needs captured', 'Unit matched', 'Viewing offered', 'Viewing booked', 'Confirmation sent'],
  Support: ['Question received', 'Intent detected', 'Answer searched', 'Escalated to person', 'Resolved'],
};

export const conversations: Conversation[] = [
  { id: 'c-1', name: 'Elena Vance', where: 'Oakwood Towers · 4B', channel: 'voice', department: 'Maintenance', urgency: 'Emergency', status: 'Waiting for approval',
    preview: 'Kitchen pipe leak, RapidFlow matched', time: '2m', intent: 'Emergency plumbing', ticket: 'MT-408', duration: '02:14', step: 9,
    summary: 'Resident reported an active water leak under the kitchen sink. AI walked her through the shut-off valve, created ticket #MT-408 and matched RapidFlow Plumbing ($320, 25 min ETA). Waiting for manager approval.',
    lines: [
      { from: 'person', text: 'Water is leaking fast from under the kitchen sink in 4B! Can someone come right away?', at: '02:11' },
      { from: 'ai', text: 'I’m sorry, Elena. Please turn the small silver valve under the sink clockwise while I arrange a plumber.', at: '02:11' },
      { from: 'person', text: 'Okay, it’s off now.', at: '02:12' },
      { from: 'ai', text: 'Thank you. I’ve logged emergency ticket #MT-408 and matched RapidFlow Plumbing (25 min, $320). Rachel is approving the dispatch now.', at: '02:12' },
    ] },
  { id: 'c-2', name: 'Marcus Thorne', where: 'Maple Court · 5D', channel: 'whatsapp', department: 'Rent', urgency: 'Medium', status: 'Waiting for approval',
    preview: 'Split December rent into 2 payments', time: '8m', intent: 'Payment plan request', step: 5,
    summary: 'After the December reminder, Marcus asked to split rent into $950 today and $950 on Dec 18. The ledger shows no missed payments this year, so the AI sent the request for approval.',
    lines: [
      { from: 'ai', text: 'Hi Marcus, a friendly reminder from Oakwood Management that December rent for 5D is due.', at: '9:00' },
      { from: 'person', text: 'Hey, can I split December rent? Half today and half on the 18th?', at: '9:41' },
      { from: 'ai', text: 'I can request that: $950 today and $950 on Dec 18. I’ll confirm once your manager approves.', at: '9:41' },
    ] },
  { id: 'c-3', name: 'Priya Nair', where: 'Cedar Lofts · lead', channel: 'voice', department: 'Leasing', urgency: 'Low', status: 'Resolved by AI',
    preview: 'Sat 11:00 AM viewing booked for 5B', time: '19m', intent: 'Viewing request', duration: '01:48', step: 6,
    summary: 'New lead asked about the two-bed loft. AI confirmed availability from Jan 1, booked a Saturday 11:00 AM viewing and texted the address and parking details.',
    lines: [
      { from: 'person', text: 'Hi! Is the two-bed loft on the 5th floor still available?', at: '00:04' },
      { from: 'ai', text: 'Yes, Cedar Lofts 5B is available from January 1st. Would you like to see it this weekend?', at: '00:09' },
      { from: 'person', text: 'Saturday morning, please.', at: '00:15' },
      { from: 'ai', text: 'Booked for Saturday 11:00 AM. I’ve texted you the address and parking details.', at: '00:21' },
    ] },
  { id: 'c-4', name: 'David Kim', where: 'Oakwood Towers · 6C', channel: 'whatsapp', department: 'Support', urgency: 'Medium', status: 'Escalated',
    preview: 'Wants a manager about the renewal fee', time: '34m', intent: 'Renewal fee question', step: 4,
    summary: 'Resident asked why the renewal includes a $150 fee and asked to speak with a manager. AI shared the policy, then escalated at his request.',
    lines: [
      { from: 'person', text: 'Why is there a $150 fee on my renewal? I’d like to talk to a manager.', at: '8:50' },
      { from: 'ai', text: 'The fee covers lease processing under your community policy. I’ve asked your manager to call you back today.', at: '8:51' },
    ] },
  { id: 'c-5', name: 'Sofia Alvarez', where: 'Cedar Lofts · 2A', channel: 'voice', department: 'Maintenance', urgency: 'High', status: 'Waiting for approval',
    preview: 'AC not cooling, $680 quote from CoolAir', time: '41m', intent: 'HVAC repair', ticket: 'MT-405', duration: '03:05', step: 9,
    summary: 'AC is blowing warm air. CoolAir diagnosed a failed compressor; the $680 quote is above the $500 auto-approval limit.',
    lines: [
      { from: 'person', text: 'My AC has been blowing warm air since this morning.', at: '00:06' },
      { from: 'ai', text: 'Thanks, Sofia. I’ve created ticket #MT-405 and CoolAir can come at 2 PM. Their quote is $680, so I need your manager’s OK first.', at: '00:40' },
    ] },
  { id: 'c-6', name: 'Jordan Lee', where: 'Cedar Lofts · 4A', channel: 'voice', department: 'Rent', urgency: 'Medium', status: 'Escalated',
    preview: 'Disputes a late fee', time: '2h', intent: 'Late-fee dispute', duration: '04:40', step: 4,
    summary: 'Resident says the payment was sent on the 1st. Ledger shows it posted on the 4th. Escalated for a human decision.',
    lines: [
      { from: 'person', text: 'I paid on the first, why do I have a late fee?', at: '00:12' },
      { from: 'ai', text: 'I can see the payment posted on the 4th. I’ve passed this to your manager to review the fee.', at: '00:30' },
    ] },
  { id: 'c-7', name: 'Tom Becker', where: 'Maple Court · 3B', channel: 'whatsapp', department: 'Maintenance', urgency: 'Low', status: 'In progress',
    preview: 'Patio screen-door latch is broken', time: '18m', intent: 'Door repair', ticket: 'MT-409', step: 7,
    summary: 'Low-priority latch repair. Ticket created, vendor matching in progress.',
    lines: [
      { from: 'person', text: 'The latch on my patio screen door broke.', at: '10:02' },
      { from: 'ai', text: 'Got it, Tom. I’ve created ticket #MT-409 and I’m finding a handyman for this week.', at: '10:02' },
    ] },
  { id: 'c-8', name: 'Owen Scott', where: 'Oakwood Towers · lead', channel: 'whatsapp', department: 'Leasing', urgency: 'Low', status: 'Resolved by AI',
    preview: 'Booked a viewing for 2C, Sat 2:30 PM', time: '10h', intent: 'Viewing request', step: 6,
    summary: 'After-hours lead asked about one-bed apartments. AI offered Oakwood 2C and booked a Saturday 2:30 PM viewing.',
    lines: [
      { from: 'person', text: 'Do you have any one-bedroom apartments?', at: '22:11' },
      { from: 'ai', text: 'Yes, Oakwood 2C is a one-bed at $2,150/month. Want to see it Saturday?', at: '22:11' },
      { from: 'person', text: 'Sure, afternoon works.', at: '22:14' },
      { from: 'ai', text: 'You’re booked for Saturday 2:30 PM. See you there!', at: '22:14' },
    ] },
];

/* -------------------------------- maintenance ------------------------------- */

export type TicketStage = 'New' | 'Vendor matched' | 'Waiting approval' | 'Scheduled' | 'Completed';
export const ticketStages: TicketStage[] = ['New', 'Vendor matched', 'Waiting approval', 'Scheduled', 'Completed'];
export interface Ticket {
  id: string; title: string; property: Property['id']; unit: string; priority: Urgency; stage: TicketStage; vendor?: string;
  cost?: number; open: string; conversationId?: string; note?: string;
}
export const tickets: Ticket[] = [
  { id: 'MT-408', title: 'Kitchen pipe leak', property: 'oakwood', unit: '4B', priority: 'Emergency', stage: 'Waiting approval', vendor: 'RapidFlow Plumbing', cost: 320, open: '2m', conversationId: 'c-1' },
  { id: 'MT-405', title: 'HVAC compressor failed', property: 'cedar', unit: '2A', priority: 'High', stage: 'Waiting approval', vendor: 'CoolAir Services', cost: 680, open: '41m', conversationId: 'c-5' },
  { id: 'MT-409', title: 'Patio screen-door latch', property: 'maple', unit: '3B', priority: 'Low', stage: 'New', open: '18m', conversationId: 'c-7' },
  { id: 'MT-407', title: 'Garage gate sensor alignment', property: 'cedar', unit: 'Gate A', priority: 'Medium', stage: 'Vendor matched', vendor: 'MetroGate Systems', cost: 240, open: '1h 12m' },
  { id: 'MT-406', title: 'Bathroom fan noisy', property: 'oakwood', unit: '3D', priority: 'Low', stage: 'Vendor matched', vendor: 'BrightSpark Electric', cost: 95, open: '3h' },
  { id: 'MT-404', title: 'Smart-lock battery swap', property: 'maple', unit: '1C', priority: 'Medium', stage: 'Scheduled', vendor: 'KeyFast Locksmith', cost: 85, open: '3h', note: 'Today 2:00 PM' },
  { id: 'MT-402', title: 'After-hours lockout', property: 'cedar', unit: '3B', priority: 'High', stage: 'Completed', vendor: 'KeyFast Locksmith', cost: 190, open: 'Closed 8h ago' },
  { id: 'MT-401', title: 'Dishwasher not draining', property: 'oakwood', unit: '5A', priority: 'Medium', stage: 'Completed', vendor: 'RapidFlow Plumbing', cost: 140, open: 'Closed yesterday' },
];

/* ------------------------------- rent reminders ----------------------------- */

export type ReplyStatus = 'Promised a date' | 'Payment plan' | 'Disputed' | 'No reply' | 'Paid';
export interface Reminder { id: string; name: string; unit: string; property: Property['id']; channel: Channel; reply: ReplyStatus; detail: string; last: string; amount: number }
export const reminders: Reminder[] = [
  { id: 'rr-1', name: 'Marcus Thorne', unit: '5D', property: 'maple', channel: 'whatsapp', reply: 'Payment plan', detail: 'Asked to split into 2 payments', last: '8m ago', amount: 1900 },
  { id: 'rr-2', name: 'Liam Patel', unit: '6A', property: 'oakwood', channel: 'whatsapp', reply: 'Promised a date', detail: 'Will pay on Dec 7', last: 'Yesterday', amount: 2125 },
  { id: 'rr-3', name: 'Jordan Lee', unit: '4A', property: 'cedar', channel: 'voice', reply: 'Disputed', detail: 'Disputes the late fee', last: '2h ago', amount: 2050 },
  { id: 'rr-4', name: 'Nina Gomez', unit: '2B', property: 'maple', channel: 'whatsapp', reply: 'No reply', detail: 'Voice follow-up on Day 5', last: '3h ago', amount: 1950 },
  { id: 'rr-5', name: 'Ava Brooks', unit: '3A', property: 'oakwood', channel: 'whatsapp', reply: 'Paid', detail: 'Paid after the reminder', last: 'Today', amount: 1975 },
  { id: 'rr-6', name: 'Noah Rossi', unit: '1D', property: 'cedar', channel: 'voice', reply: 'Promised a date', detail: 'Will pay on Dec 9', last: 'Today', amount: 2375 },
  { id: 'rr-7', name: 'Mia Okafor', unit: '2A', property: 'oakwood', channel: 'whatsapp', reply: 'No reply', detail: 'Second WhatsApp sent', last: '5h ago', amount: 1925 },
  { id: 'rr-8', name: 'Ethan Kim', unit: '4C', property: 'maple', channel: 'whatsapp', reply: 'Paid', detail: 'Paid after the reminder', last: 'Yesterday', amount: 1950 },
];
export const reminderSummary = { reminded: 38, promised: 21, plans: 5, noReply: 12 };

/* ---------------------------------- leasing --------------------------------- */

export type LeadStage = 'New inquiry' | 'Viewing booked' | 'Follow-up' | 'Handed to agent';
export const leadStages: LeadStage[] = ['New inquiry', 'Viewing booked', 'Follow-up', 'Handed to agent'];
export interface Lead { id: string; name: string; channel: Channel; want: string; stage: LeadStage; afterHours: boolean; when?: string }
export const leads: Lead[] = [
  { id: 'ld-1', name: 'Alex Rivera', channel: 'whatsapp', want: '1-bed · Oakwood 2C', stage: 'New inquiry', afterHours: true },
  { id: 'ld-2', name: 'Samira Khan', channel: 'voice', want: 'Pet-friendly loft', stage: 'New inquiry', afterHours: false },
  { id: 'ld-3', name: 'Priya Nair', channel: 'voice', want: 'Cedar Lofts 5B', stage: 'Viewing booked', afterHours: false, when: 'Sat 11:00 AM' },
  { id: 'ld-4', name: 'Owen Scott', channel: 'whatsapp', want: 'Oakwood 2C', stage: 'Viewing booked', afterHours: true, when: 'Sat 2:30 PM' },
  { id: 'ld-5', name: 'Maya Lin', channel: 'whatsapp', want: 'Asked for parking rates', stage: 'Follow-up', afterHours: true },
  { id: 'ld-6', name: 'Daniel Ross', channel: 'voice', want: 'Ready to move in Dec 15', stage: 'Handed to agent', afterHours: false },
];
export const viewings = [
  { id: 'v1', day: 'Sat', date: 'Dec 6', time: '11:00 AM', who: 'Priya Nair', unit: 'Cedar Lofts · 5B', by: 'Voice AI' },
  { id: 'v2', day: 'Sat', date: 'Dec 6', time: '2:30 PM', who: 'Owen Scott', unit: 'Oakwood Towers · 2C', by: 'WhatsApp AI' },
  { id: 'v3', day: 'Mon', date: 'Dec 8', time: '5:30 PM', who: 'Samira Khan', unit: 'Maple Court · 4D', by: 'Voice AI' },
];

/* ---------------------------------- vendors --------------------------------- */

export interface Vendor { id: string; name: string; trade: string; area: string; preferred: boolean; jobs: number; responseMin: number; rating: number; phone: string }
export const vendors: Vendor[] = [
  { id: 'vd-1', name: 'RapidFlow Plumbing', trade: 'Plumbing', area: 'All properties', preferred: true, jobs: 42, responseMin: 22, rating: 4.9, phone: '+1 (555) 013-2201' },
  { id: 'vd-2', name: 'CoolAir Services', trade: 'HVAC', area: 'All properties', preferred: true, jobs: 28, responseMin: 45, rating: 4.7, phone: '+1 (555) 013-4410' },
  { id: 'vd-3', name: 'KeyFast Locksmith', trade: 'Locksmith (24/7)', area: 'All properties', preferred: true, jobs: 19, responseMin: 18, rating: 4.8, phone: '+1 (555) 017-0099' },
  { id: 'vd-4', name: 'MetroGate Systems', trade: 'Access & gates', area: 'Cedar Lofts', preferred: false, jobs: 14, responseMin: 75, rating: 4.3, phone: '+1 (555) 012-7781' },
  { id: 'vd-5', name: 'BrightSpark Electric', trade: 'Electrical', area: 'Oakwood, Maple', preferred: false, jobs: 11, responseMin: 60, rating: 4.5, phone: '+1 (555) 018-3322' },
  { id: 'vd-6', name: 'FixRight Handyman', trade: 'General repairs', area: 'All properties', preferred: false, jobs: 23, responseMin: 90, rating: 4.4, phone: '+1 (555) 014-5566' },
];

/* ---------------------------------- reports --------------------------------- */

export const reportSeries = {
  automation30: [89, 90, 90, 91, 92, 91, 92, 93, 92, 93, 94, 93, 93, 94, 94, 93, 94, 95, 94, 94, 95, 94, 95, 94, 95, 95, 94, 95, 94, 94],
  ticketsWeekly: [{ label: 'Wk 1', v: 14 }, { label: 'Wk 2', v: 19 }, { label: 'Wk 3', v: 16 }, { label: 'Wk 4', v: 19 }],
  resolveHoursWeekly: [5.6, 4.9, 4.4, 4.2],
  rentOutcome: [
    { label: 'Paid', v: 10, color: '#16A34A' },
    { label: 'Promised a date', v: 11, color: '#D2FB3B' },
    { label: 'Payment plan', v: 5, color: '#F59E0B' },
    { label: 'No reply / disputed', v: 12, color: '#9CA3AF' },
  ],
  leasingDaily: [
    { label: 'Mon', after: 4, office: 3 }, { label: 'Tue', after: 3, office: 4 }, { label: 'Wed', after: 5, office: 2 },
    { label: 'Thu', after: 6, office: 3 }, { label: 'Fri', after: 7, office: 2 }, { label: 'Sat', after: 3, office: 1 }, { label: 'Sun', after: 2, office: 2 },
  ],
  savingsCumulative: [0, 1.6, 3.3, 5.1, 7.0, 8.6, 10.2, 11.9, 13.5, 14.9], // thousands, over 30 days
};

/* ------------------------------ automations etc ----------------------------- */

export const workflowToggles = [
  { id: 'wf-maint', name: '24/7 maintenance triage', desc: '11-step intake, vendor matching and human approval', on: true, runs: 284 },
  { id: 'wf-rent', name: 'Monthly rent reminders', desc: 'WhatsApp on day 3, voice follow-up on day 5', on: true, runs: 416 },
  { id: 'wf-lease', name: 'After-hours leasing', desc: 'Answers inquiries and books viewings into open slots', on: true, runs: 142 },
  { id: 'wf-support', name: 'Resident questions', desc: 'Answers FAQs from your knowledge base', on: true, runs: 631 },
];
export const recentQuotes = [95, 140, 190, 240, 85, 320, 680, 410, 520, 130, 260, 760, 175, 330, 90, 445, 610, 210, 150, 380, 55, 900, 270, 120, 495, 230, 340, 580, 160, 205];
export const knowledgeBase = [
  { id: 'kb-1', name: 'Pet policy and monthly pet fee.pdf', size: '182 KB', updated: 'Nov 28' },
  { id: 'kb-2', name: 'Parking and guest pass rules.pdf', size: '96 KB', updated: 'Nov 12' },
  { id: 'kb-3', name: 'Trash and quiet hours handbook.pdf', size: '240 KB', updated: 'Oct 30' },
  { id: 'kb-4', name: 'Amenity booking guide.docx', size: '58 KB', updated: 'Oct 21' },
];
export const team = [
  { id: 't1', name: 'Rachel Mercer', role: 'Operations Lead', perm: 'Approver', initials: 'RM' },
  { id: 't2', name: 'Carlos Vega', role: 'Maintenance Supervisor', perm: 'Approver', initials: 'CV' },
  { id: 't3', name: 'Hannah Cho', role: 'Leasing Coordinator', perm: 'Viewer', initials: 'HC' },
];
export const alertContacts = [
  { id: 'ac-1', name: 'Rachel Mercer', label: 'Primary', phone: '+1 (555) 014-8821' },
  { id: 'ac-2', name: 'On-call maintenance lead', label: 'Backup', phone: '+1 (555) 019-4410' },
];
