import { useState, type FormEvent } from 'react';
import { Loader2, LogIn } from 'lucide-react';
import { LogoMark, Wordmark } from '@/components/ui';
import { useAuth } from '@/lib/auth';

/** P10-1: dashboard login (POST /api/v1/auth/login). */
export default function Login({ notice }: { notice?: string }) {
  const { login } = useAuth();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await login(email.trim(), password);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center bg-bg px-4">
      <form onSubmit={submit} className="card w-full max-w-sm p-6" aria-labelledby="login-title" data-testid="login-form">
        <div className="mb-5 flex items-center gap-2.5">
          <LogoMark size={36} tile />
          <Wordmark height={19} className="text-ink" />
        </div>
        <h1 id="login-title" className="text-title-md text-ink">Log in</h1>
        <p className="mb-4 mt-1 text-body-sm text-muted">Use your UnitRally dashboard account.</p>
        {notice && !error && (
          <p role="status" className="mb-3 rounded-md border border-line bg-sunken px-3 py-2 text-body-sm text-ink">{notice}</p>
        )}
        {error && (
          <p role="alert" data-testid="login-error" className="mb-3 rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-body-sm text-ink">{error}</p>
        )}
        <label className="mb-3 block">
          <span className="mb-1 block text-label-md text-ink">Email</span>
          <input className="input" type="email" autoComplete="username" required value={email}
            onChange={(e) => setEmail(e.target.value)} name="email" />
        </label>
        <label className="mb-5 block">
          <span className="mb-1 block text-label-md text-ink">Password</span>
          <input className="input" type="password" autoComplete="current-password" required value={password}
            onChange={(e) => setPassword(e.target.value)} name="password" />
        </label>
        <button type="submit" className="btn-primary w-full" disabled={busy}>
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <LogIn className="h-4 w-4" />}
          {busy ? 'Logging in…' : 'Log in'}
        </button>
      </form>
    </main>
  );
}
