/** "Ask UnitRally" — a small local intent matcher used for the demo.
 *  In production, send the question to the backend agent and render its answer the same way. */
import { nav } from '@/components/layout/nav';

export interface AskAnswer {
  q: string;
  text: string;
  sources: string;
  action?: { label: string; done: string };
  go?: { label: string; to: string };
}

export const suggestions = [
  'Which units have open maintenance?',
  'Send a rent reminder to Maple 2B',
  'Summarize after-hours leasing leads',
  'How much did the AI save us this month?',
];

export function ask(question: string): AskAnswer {
  const q = question.trim();
  const s = q.toLowerCase();

  const page = nav.flatMap((g) => g.items).find((i) => s === i.label.toLowerCase() || s === `go to ${i.label.toLowerCase()}` || s === `open ${i.label.toLowerCase()}`);
  if (page) return { q, text: `Opening ${page.label}.`, sources: 'Navigation', go: { label: `Go to ${page.label}`, to: page.to } };

  if (/(maint|repair|ticket|leak|broken|fix)/.test(s))
    return {
      q, sources: 'Maintenance board (5 open) · Live calls (1)',
      text: '5 tickets are open. The urgent ones: Oakwood 4B has an emergency kitchen pipe leak (RapidFlow ready, $320, waiting for your OK) and Cedar Lofts 2A needs a $680 HVAC compressor. The rest are routine: Maple 1C smart-lock battery (today 2 PM), Maple 3B screen-door latch and the Cedar garage gate sensor.',
      go: { label: 'Open maintenance board', to: '/maintenance' },
    };
  if (/(remind|rent|overdue|late|pay)/.test(s)) {
    const unit = (s.match(/\b(\d[a-d])\b/i)?.[1] ?? '2B').toUpperCase();
    return {
      q, sources: 'Rent reminders · WhatsApp Business',
      text: `Ready to send a friendly December rent reminder on WhatsApp to the resident of ${unit}. They haven’t replied to the first message, so this one offers a callback or a payment plan.`,
      action: { label: 'Send reminder', done: `Reminder sent to ${unit} on WhatsApp` },
    };
  }
  if (/(leas|lead|viewing|tour|after.?hours|vacan)/.test(s))
    return {
      q, sources: 'Leasing pipeline · Voice and WhatsApp transcripts',
      text: '7 after-hours inquiries came in last night. 2 viewings are booked for Saturday (Cedar 5B at 11:00 AM, Oakwood 2C at 2:30 PM), 1 lead asked for parking rates and is in follow-up, and Daniel Ross is ready to move in on Dec 15, so he went to your leasing agent.',
      go: { label: 'Open leasing', to: '/leasing' },
    };
  if (/(save|saving|roi|hours|worth|value|money)/.test(s))
    return {
      q, sources: 'Reports · ROI (last 30 days)',
      text: 'In the last 30 days the AI handled 4,120 conversations and saved about 512 staff hours, roughly $14,863 at $29 per hour. It also answered 792 calls that would have been missed, 64% of them after office hours.',
      go: { label: 'Open reports', to: '/reports' },
    };
  if (/(approv|waiting|pending|ok)/.test(s))
    return { q, sources: 'Approvals queue', text: 'There are approvals waiting for you, including one emergency plumber dispatch at Oakwood 4B. You can approve it right from the Approvals page or the Overview.', go: { label: 'Open approvals', to: '/approvals' } };
  if (/(vendor|plumb|hvac|locksmith|electric)/.test(s))
    return { q, sources: 'Vendors', text: 'Your fastest preferred vendors are KeyFast Locksmith (18 min average), RapidFlow Plumbing (22 min) and CoolAir Services (45 min).', go: { label: 'Open vendors', to: '/vendors' } };

  return {
    q, sources: 'UnitRally agent (preview)',
    text: 'In the live product the UnitRally agent answers this from your own property data and can take the action for you, like booking a vendor or sending a reminder.',
  };
}
