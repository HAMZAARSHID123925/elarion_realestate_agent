import { AnimatePresence, motion } from 'framer-motion';
import { BellRing, Moon, Phone, Plus, Sun, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { toast } from 'sonner';
import { alertContacts, manager, team } from '@/data/mock';
import { playAlert } from '@/lib/utils';
import { useStore } from '@/state/store';
import { Avatar, Badge, Modal, Page, PageHeader, Reveal, Toggle } from '@/components/ui';
import AssistantPersona from '@/components/settings/AssistantPersona';

export default function Settings() {
  const { soundOn, setSoundOn, dark, toggleDark } = useStore();
  const [contacts, setContacts] = useState(alertContacts);
  const [members, setMembers] = useState(team);
  const [channels, setChannels] = useState({ call: true, whatsapp: true, push: true });
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ name: '', phone: '' });

  const add = (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.phone.trim()) return;
    setContacts((c) => [...c, { id: `ac-${Date.now()}`, name: form.name.trim(), label: 'Backup', phone: form.phone.trim() }]);
    toast.success(`${form.name} will be alerted on emergencies`);
    setForm({ name: '', phone: '' }); setOpen(false);
  };

  return (
    <Page>
      <Reveal><PageHeader title="Settings" subtitle="Who gets alerted, who can approve, and which channels are connected." /></Reveal>
      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <Reveal className="lg:col-span-2"><AssistantPersona /></Reveal>
        <Reveal className="flex flex-col gap-4 rounded-lg border border-bad/30 bg-bad-soft/50 p-5 dark:bg-bad-soft/20">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="flex items-center gap-2 text-headline-md"><BellRing className="h-5 w-5 text-bad" /> Emergency alerts</h2>
              <p className="text-body-sm text-muted">These people are alerted the moment the AI detects an emergency.</p>
            </div>
            <button type="button" className="btn-ghost shrink-0" onClick={() => setOpen(true)}><Plus className="h-4 w-4" /> Add</button>
          </div>
          <ul className="flex flex-col gap-2">
            <AnimatePresence initial={false}>
              {contacts.map((c) => (
                <motion.li key={c.id} layout initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: 'auto' }} exit={{ opacity: 0, height: 0 }}
                  className="flex items-center gap-3 rounded-md border border-line bg-card p-3">
                  <Phone className="h-4 w-4 text-muted" />
                  <div className="min-w-0 flex-1"><p className="text-label-md">{c.name}</p><p className="text-body-sm text-muted num">{c.phone}</p></div>
                  <Badge tone={c.label === 'Primary' ? 'bad' : 'neutral'}>{c.label}</Badge>
                  {c.label !== 'Primary' && <button type="button" aria-label={`Remove ${c.name}`} className="btn-quiet h-8 min-h-0 w-8 px-0" onClick={() => setContacts((x) => x.filter((y) => y.id !== c.id))}><Trash2 className="h-4 w-4" /></button>}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
          <div className="flex flex-col gap-2 rounded-md border border-line bg-card p-3">
            {([['call', 'Phone call'], ['whatsapp', 'WhatsApp message'], ['push', 'Dashboard banner']] as const).map(([k, l]) => (
              <div key={k} className="flex items-center justify-between text-body-sm"><span>{l}</span><Toggle size="sm" label={l} on={channels[k]} onChange={(v) => setChannels({ ...channels, [k]: v })} /></div>
            ))}
            <div className="flex items-center justify-between text-body-sm"><span>Alert sound on this device</span><Toggle size="sm" label="Alert sound" on={soundOn} onChange={setSoundOn} /></div>
          </div>
          <button type="button" className="btn bg-bad text-white hover:bg-bad/90" onClick={() => { if (soundOn) playAlert(); toast.error('Test alert: this is how an emergency looks and sounds', { duration: 4000 }); }}>
            <BellRing className="h-4 w-4" /> Send a test alert
          </button>
        </Reveal>

        <Reveal className="card flex flex-col gap-3 p-5">
          <h2 className="text-headline-md">Channels and integrations</h2>
          {[
            { n: 'Voice calls', d: 'VAPI · your main office number', s: 'Connected' },
            { n: 'WhatsApp Business', d: 'Meta Cloud API · +1 (555) 010-2000', s: 'Connected' },
            { n: 'Property management software', d: 'Sync residents, units and ledgers', s: 'Coming soon' },
            { n: 'SMS and email', d: 'More ways for residents to reach you', s: 'Coming soon' },
          ].map((i) => (
            <div key={i.n} className="flex items-center gap-3 rounded-md border border-line bg-sunken p-3.5">
              <span className={i.s === 'Connected' ? 'live-dot' : 'h-2 w-2 rounded-full bg-line2'} />
              <div className="min-w-0 flex-1"><p className="text-label-md">{i.n}</p><p className="text-body-sm text-muted">{i.d}</p></div>
              <Badge tone={i.s === 'Connected' ? 'ok' : 'neutral'}>{i.s}</Badge>
            </div>
          ))}
        </Reveal>

        <Reveal className="card flex flex-col gap-3 p-5">
          <h2 className="text-headline-md">Team and roles</h2>
          <p className="-mt-1 text-body-sm text-muted">Approvers can approve costs, payment plans and emergencies.</p>
          {members.map((m) => (
            <div key={m.id} className="flex items-center gap-3 rounded-md border border-line p-3">
              <Avatar initials={m.initials} />
              <div className="min-w-0 flex-1"><p className="text-label-md">{m.name}</p><p className="text-body-sm text-muted">{m.role}</p></div>
              <label htmlFor={`role-${m.id}`} className="sr-only">Role for {m.name}</label>
              <select id={`role-${m.id}`} className="input min-h-[34px] w-auto py-0 text-label-md" value={m.perm}
                onChange={(e) => { setMembers((x) => x.map((y) => (y.id === m.id ? { ...y, perm: e.target.value } : y))); toast.success(`${m.name} is now ${e.target.value === 'Approver' ? 'an' : 'a'} ${e.target.value}`); }}>
                <option>Approver</option><option>Viewer</option>
              </select>
            </div>
          ))}
        </Reveal>

        <Reveal className="card flex flex-col gap-4 p-5">
          <h2 className="text-headline-md">Profile and appearance</h2>
          <div className="flex items-center gap-3">
            <Avatar initials={manager.initials} className="h-12 w-12 text-title-md" />
            <div><p className="text-title-md">{manager.name}</p><p className="text-body-sm text-muted">{manager.role} · {manager.company}</p></div>
          </div>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div><label htmlFor="email" className="label">Email</label><input id="email" className="input mt-1" defaultValue="rachel@oakwoodmgmt.com" /></div>
            <div><label htmlFor="tz" className="label">Time zone</label>
              <select id="tz" className="input mt-1" defaultValue="Central (US)"><option>Central (US)</option><option>Eastern (US)</option><option>Pacific (US)</option><option>London (UK)</option><option>Dubai (UAE)</option></select></div>
          </div>
          <div className="flex items-center justify-between rounded-md border border-line bg-sunken p-3">
            <span className="flex items-center gap-2 text-body-sm">{dark ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />} Dark mode</span>
            <Toggle label="Dark mode" on={dark} onChange={toggleDark} />
          </div>
        </Reveal>
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title="Add an alert contact">
        <form onSubmit={add} className="flex flex-col gap-3">
          <div><label htmlFor="cn" className="label">Name or role</label><input id="cn" className="input mt-1" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} placeholder="e.g. Weekend on-call" required /></div>
          <div><label htmlFor="cp" className="label">Phone</label><input id="cp" className="input mt-1" value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="+1 (555) 000-0000" required /></div>
          <div className="mt-2 flex justify-end gap-2"><button type="button" className="btn-ghost" onClick={() => setOpen(false)}>Cancel</button><button type="submit" className="btn-primary">Add contact</button></div>
        </form>
      </Modal>
    </Page>
  );
}
