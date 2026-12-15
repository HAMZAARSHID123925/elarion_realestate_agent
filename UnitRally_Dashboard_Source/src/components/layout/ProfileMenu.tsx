import { useEffect, useRef, useState, type FormEvent } from 'react';
import { KeyRound, LogOut } from 'lucide-react';
import { toast } from 'sonner';
import { Avatar, Modal, initialsOf } from '@/components/ui';
import { apiChangePassword } from '@/lib/api/client';
import { displayName, roleLabel, useAuth } from '@/lib/auth';

/** P10-1: the logged-in user in the top bar, with Change password and Log out. */
export function ProfileMenu() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  const [changing, setChanging] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  if (!user) return null;
  const name = displayName(user);
  const loginOff = !user.auth_enabled;

  return (
    <div ref={ref} className="relative hidden sm:block">
      <button type="button" onClick={() => setOpen((v) => !v)} aria-haspopup="menu" aria-expanded={open}
        aria-label="Your profile" data-testid="profile-button"
        className="flex items-center gap-2 rounded-full border border-line bg-card py-1 pl-1 pr-3 transition hover:border-forest dark:hover:border-lime">
        <Avatar initials={initialsOf(name) || '?'} className="h-8 w-8" />
        <span className="text-label-md" data-testid="profile-name">{name}</span>
      </button>
      {open && (
        <div role="menu" className="absolute right-0 top-12 z-50 w-64 rounded-lg border border-line bg-card p-2 shadow-lift">
          <div className="px-2 py-2">
            <p className="truncate text-label-md text-ink">{name}</p>
            {user.email && <p className="truncate text-body-sm text-muted">{user.email}</p>}
            <p className="mt-1 text-label-sm text-muted" data-testid="profile-role">
              Role: {roleLabel[user.role] ?? user.role}{loginOff ? ' (login is switched off)' : ''}
            </p>
          </div>
          {!loginOff && (
            <>
              <button type="button" role="menuitem" className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-body-sm text-ink hover:bg-sunken"
                onClick={() => { setOpen(false); setChanging(true); }}>
                <KeyRound className="h-4 w-4" /> Change password
              </button>
              <button type="button" role="menuitem" data-testid="logout" className="flex w-full items-center gap-2 rounded px-2 py-2 text-left text-body-sm text-ink hover:bg-sunken"
                onClick={() => { setOpen(false); void logout(); }}>
                <LogOut className="h-4 w-4" /> Log out
              </button>
            </>
          )}
        </div>
      )}
      <ChangePassword open={changing} onClose={() => setChanging(false)} />
    </div>
  );
}

function ChangePassword({ open, onClose }: { open: boolean; onClose: () => void }) {
  const [current, setCurrent] = useState('');
  const [next, setNext] = useState('');
  const [again, setAgain] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (open) {
      setCurrent(''); setNext(''); setAgain(''); setError(null);
    }
  }, [open]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (next !== again) return setError('The two new passwords are different.');
    if (next.length < 12) return setError('The new password needs at least 12 characters.');
    setBusy(true);
    setError(null);
    try {
      await apiChangePassword(current, next);
      toast.success('Password changed.');
      onClose();
    } catch (err) {
      setError((err instanceof Error ? err.message : String(err)).replace(/^Backend returned \d+: /, ''));
    } finally {
      setBusy(false);
    }
  }

  return (
    <Modal open={open} onClose={onClose} title="Change password">
      <form onSubmit={submit} className="space-y-3">
        {error && <p role="alert" className="rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-body-sm text-ink">{error}</p>}
        <label className="block">
          <span className="mb-1 block text-label-md text-ink">Current password</span>
          <input className="input" type="password" autoComplete="current-password" required value={current} onChange={(e) => setCurrent(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-label-md text-ink">New password (at least 12 characters)</span>
          <input className="input" type="password" autoComplete="new-password" required value={next} onChange={(e) => setNext(e.target.value)} />
        </label>
        <label className="block">
          <span className="mb-1 block text-label-md text-ink">New password again</span>
          <input className="input" type="password" autoComplete="new-password" required value={again} onChange={(e) => setAgain(e.target.value)} />
        </label>
        <div className="flex justify-end gap-2 pt-1">
          <button type="button" className="btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn-primary" disabled={busy}>{busy ? 'Saving…' : 'Change password'}</button>
        </div>
      </form>
    </Modal>
  );
}
