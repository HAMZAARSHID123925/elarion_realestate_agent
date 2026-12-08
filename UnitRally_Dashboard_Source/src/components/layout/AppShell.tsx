import { AnimatePresence, motion } from 'framer-motion';
import { AlertTriangle, Bell, ChevronRight, FlaskConical, Grid2x2, Moon, Search, Sun, X } from 'lucide-react';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation, useNavigate } from 'react-router-dom';
import { approvals, liveCalls, manager } from '@/data/mock';
import { connectedRoutes, liveFeatures, placeholderUser } from '@/lib/features';
import { cn, playAlert } from '@/lib/utils';
import { useStore } from '@/state/store';
import { Avatar, LogoMark, Wordmark } from '@/components/ui';
import { CommandPalette } from './Ask';
import { useApprovalCount } from '@/lib/api/approvalsCount';
import { allItems, mobileTabs, nav, type NavItem } from './nav';

function NavBadge({ item }: { item: NavItem }) {
  // Live count from GET /api/v1/approvals (null while loading or on error -> no badge).
  const pendingCount = useApprovalCount(item.badge === 'approvals' && liveFeatures.approvalsBadge) ?? 0;
  if (item.badge === 'live' && !liveFeatures.liveCallsBadge) return null;
  if (item.badge === 'approvals' && !liveFeatures.approvalsBadge) return null;
  if (item.badge === 'live') return <span className="ml-auto rounded-full bg-lime px-2 py-0.5 text-label-sm text-forest num">{liveCalls.length} live</span>;
  if (item.badge === 'approvals' && pendingCount > 0)
    return (
      <motion.span key={pendingCount} initial={{ scale: 1.4 }} animate={{ scale: 1 }} className="ml-auto inline-flex min-w-[22px] justify-center rounded-full bg-bad px-1.5 py-0.5 text-label-sm text-white num">
        {pendingCount}
      </motion.span>
    );
  return null;
}

function Sidebar() {
  return (
    <div className="hidden w-[248px] shrink-0 border-r border-forest-500/60 bg-forest dark:bg-forest-900 lg:block">
    <aside className="on-dark sticky top-0 flex h-screen flex-col text-cream">
      <Link to="/" className="flex items-center gap-2.5 px-5 pb-4 pt-5" aria-label="UnitRally AI home">
        <LogoMark size={36} tile />
        <Wordmark height={19} className="text-cream" />
        <span className="rounded-sm bg-lime px-1.5 py-0.5 text-label-sm text-forest">AI</span>
      </Link>
      <nav aria-label="Main navigation" className="thin-scroll flex-1 overflow-y-auto px-3 pb-3">
        {nav.map((g) => (
          <div key={g.label} className="mt-3 first:mt-1">
            <p className="px-3 pb-1 text-[10.5px] font-semibold uppercase tracking-[0.08em] text-cream/45">{g.label}</p>
            {g.items.map((item) => (
              <NavLink key={item.to} to={item.to} end={item.to === '/'}
                className={({ isActive }) => cn('group relative flex min-h-[40px] items-center gap-3 rounded-full px-3 text-[13.5px] font-medium transition-colors',
                  isActive ? 'text-forest' : 'text-cream/70 hover:bg-white/5 hover:text-cream')}>
                {({ isActive }) => (
                  <>
                    {isActive && <motion.span layoutId="nav-pill" className="absolute inset-0 rounded-full bg-lime" transition={{ type: 'spring', stiffness: 500, damping: 40 }} />}
                    <item.icon className="relative h-[18px] w-[18px] shrink-0 transition-transform group-hover:translate-x-0.5" strokeWidth={isActive ? 2.4 : 1.9} />
                    <span className="relative transition-transform group-hover:translate-x-0.5">{item.label}</span>
                    <span className="relative ml-auto"><NavBadge item={item} /></span>
                  </>
                )}
              </NavLink>
            ))}
          </div>
        ))}
      </nav>
      {liveFeatures.agentsOnline && (
        <div className="m-3 rounded-lg border border-white/10 bg-white/5 p-3.5">
          <div className="flex items-center gap-2 text-label-md"><span className="live-dot" /> 4 AI agents online</div>
          <p className="mt-1 text-body-sm text-cream/60">Voice and WhatsApp answered 24/7</p>
        </div>
      )}
    </aside>
    </div>
  );
}

function EmergencyBanner() {
  const store = useStore();
  const { decide, soundOn } = store;
  const emergencyActive = liveFeatures.emergencyBanner && store.emergencyActive;
  const [hidden, setHidden] = useState(false);
  const played = useRef(false);
  const navigate = useNavigate();
  const a = approvals[0];

  // Browsers only allow sound after a user gesture, so the alert plays on the first interaction.
  useEffect(() => {
    if (!emergencyActive || !soundOn || played.current) return;
    const once = () => { if (!played.current) { played.current = true; playAlert(); } };
    window.addEventListener('pointerdown', once, { once: true });
    return () => window.removeEventListener('pointerdown', once);
  }, [emergencyActive, soundOn]);

  return (
    <AnimatePresence initial={false}>
      {emergencyActive && !hidden && (
        <motion.div role="alert" initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }} className="overflow-hidden">
          <div className="alarm flex flex-wrap items-center gap-x-4 gap-y-2 px-4 py-2.5 text-white sm:px-6">
            <span className="flex items-center gap-2 text-label-md uppercase tracking-wide"><AlertTriangle className="h-4 w-4" /> Emergency</span>
            <p className="min-w-0 flex-1 text-body-sm">
              <b className="font-semibold">Water leak at {a.where}.</b> <span className="opacity-90">RapidFlow Plumbing is ready (25 min, $320). Alert contacts notified.</span>
            </p>
            <div className="flex items-center gap-2">
              <button type="button" className="btn min-h-[34px] bg-white text-bad hover:bg-white/90" onClick={() => decide(a.id, 'ok')}>Approve dispatch</button>
              <button type="button" className="btn min-h-[34px] border border-white/40 text-white hover:bg-white/10" onClick={() => navigate('/approvals')}>Review</button>
              <button type="button" aria-label="Hide alert" className="btn min-h-[34px] px-2 text-white/80 hover:bg-white/10" onClick={() => setHidden(true)}><X className="h-4 w-4" /></button>
            </div>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  );
}

function Notifications() {
  const store = useStore();
  const pendingCount = liveFeatures.notifications ? store.pendingCount : 0;
  const emergencyActive = liveFeatures.notifications && store.emergencyActive;
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, []);
  const items = (liveFeatures.notifications ? [
    emergencyActive && { tone: 'bg-bad', title: 'Emergency: water leak at Oakwood 4B', sub: 'Approve the plumber dispatch', to: '/approvals' },
    pendingCount > 0 && { tone: 'bg-warn', title: `${pendingCount} approval${pendingCount > 1 ? 's' : ''} waiting`, sub: 'Quotes, payment plans and callbacks', to: '/approvals' },
    { tone: 'bg-lime', title: '2 viewings booked overnight', sub: 'Cedar 5B and Oakwood 2C on Saturday', to: '/leasing' },
    { tone: 'bg-ok', title: 'Lockout resolved at Cedar 3B', sub: 'KeyFast closed the job at 11:58 PM', to: '/maintenance' },
  ] : []).filter(Boolean) as { tone: string; title: string; sub: string; to: string }[];
  return (
    <div className="relative" ref={ref}>
      <button type="button" aria-label={`Notifications${emergencyActive ? ', 1 emergency' : ''}`} aria-expanded={open} onClick={() => setOpen(!open)}
        className="btn-ghost relative h-10 w-10 min-h-0 px-0">
        <Bell className="h-[18px] w-[18px]" />
        {emergencyActive && <span className="live-dot red absolute right-2 top-2 h-2 w-2" />}
      </button>
      <AnimatePresence>
        {open && (
          <motion.div initial={{ opacity: 0, y: -6, scale: 0.98 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -6, scale: 0.98 }}
            className="card absolute right-0 top-12 z-50 w-[320px] p-2 shadow-lift">
            <p className="px-2 pb-1 pt-1 text-label-md text-muted">Notifications</p>
            {items.length === 0 && <p className="px-2 pb-2 text-body-sm text-muted">No notifications yet. They’ll appear here once alerts are connected.</p>}
            {items.map((n) => (
              <Link key={n.title} to={n.to} onClick={() => setOpen(false)} className="flex items-start gap-3 rounded px-2 py-2.5 transition hover:bg-sunken">
                <span className={cn('mt-1.5 h-2 w-2 shrink-0 rounded-full', n.tone)} />
                <span className="min-w-0 flex-1"><span className="block text-label-md">{n.title}</span><span className="block text-body-sm text-muted">{n.sub}</span></span>
                <ChevronRight className="mt-1 h-4 w-4 text-muted" />
              </Link>
            ))}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
}

function TopBar() {
  const { dark, toggleDark, setAskOpen } = useStore();
  const { pathname } = useLocation();
  return (
    <header className="sticky top-0 z-40 border-b border-line/70 bg-bg/80 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-[1280px] items-center gap-3 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2 lg:hidden" aria-label="UnitRally AI home">
          <LogoMark size={32} tile className="border border-line" />
          <Wordmark height={16} className="text-ink" />
        </Link>
        {pathname !== '/' ? (
          <button type="button" onClick={() => setAskOpen(true)}
            className="group ml-auto flex h-10 w-full max-w-[420px] items-center gap-2 rounded-md border border-line bg-card px-3 text-left text-body-sm text-muted transition hover:border-forest dark:hover:border-lime lg:ml-0">
            <Search className="h-4 w-4" />
            <span className="flex-1 truncate">{liveFeatures.ask ? 'Ask UnitRally or jump to a page…' : 'Jump to a page…'}</span>
            <kbd className="hidden rounded border border-line bg-sunken px-1.5 py-0.5 text-label-sm sm:inline">Ctrl K</kbd>
          </button>
        ) : <div className="hidden flex-1 lg:block" />}
        <div className={cn('flex items-center gap-2', pathname === '/' && 'ml-auto')}>
          <button type="button" onClick={toggleDark} aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'} className="btn-ghost h-10 w-10 min-h-0 px-0">
            <AnimatePresence mode="wait" initial={false}>
              <motion.span key={dark ? 'sun' : 'moon'} initial={{ rotate: -90, opacity: 0 }} animate={{ rotate: 0, opacity: 1 }} exit={{ rotate: 90, opacity: 0 }} transition={{ duration: 0.2 }}>
                {dark ? <Sun className="h-[18px] w-[18px]" /> : <Moon className="h-[18px] w-[18px]" />}
              </motion.span>
            </AnimatePresence>
          </button>
          <Notifications />
          <Link to="/settings" className="hidden items-center gap-2 rounded-full border border-line bg-card py-1 pl-1 pr-3 transition hover:border-forest dark:hover:border-lime sm:flex" aria-label="Your profile">
            <Avatar initials={liveFeatures.profile ? manager.initials : placeholderUser.initials} className="h-8 w-8" />
            <span className="text-label-md">{liveFeatures.profile ? manager.short : placeholderUser.short}</span>
          </Link>
        </div>
      </div>
    </header>
  );
}

function MobileNav() {
  const pendingCount = useApprovalCount(liveFeatures.approvalsBadge) ?? 0;
  const [more, setMore] = useState(false);
  const { pathname } = useLocation();
  useEffect(() => setMore(false), [pathname]);
  const tabs = mobileTabs.map((t) => allItems.find((i) => i.to === t)!);
  const inMore = !mobileTabs.includes(pathname);
  return (
    <>
      <nav aria-label="Mobile navigation" className="fixed inset-x-0 bottom-0 z-50 flex items-stretch justify-around border-t border-forest-500 bg-forest px-1 pb-[env(safe-area-inset-bottom)] text-cream lg:hidden">
        {tabs.map((t) => (
          <NavLink key={t.to} to={t.to} end={t.to === '/'} className={({ isActive }) => cn('relative flex min-h-[58px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', isActive ? 'text-lime' : 'text-cream/65')}>
            <t.icon className="h-5 w-5" />
            {t.short ?? t.label}
            {t.badge === 'approvals' && pendingCount > 0 && <span className="absolute right-[22%] top-2 rounded-full bg-bad px-1.5 text-[10px] text-white">{pendingCount}</span>}
          </NavLink>
        ))}
        <button type="button" onClick={() => setMore(true)} className={cn('flex min-h-[58px] flex-1 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold', inMore ? 'text-lime' : 'text-cream/65')}>
          <Grid2x2 className="h-5 w-5" /> More
        </button>
      </nav>
      <AnimatePresence>
        {more && (
          <motion.div className="fixed inset-0 z-[60] bg-forest-900/50 lg:hidden" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} onClick={() => setMore(false)}>
            <motion.div initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ type: 'spring', stiffness: 400, damping: 40 }}
              onClick={(e) => e.stopPropagation()} className="absolute inset-x-0 bottom-0 rounded-t-xl bg-card p-4 pb-8">
              <div className="mx-auto mb-3 h-1 w-10 rounded-full bg-line2" />
              {nav.map((g) => (
                <div key={g.label} className="mb-3">
                  <p className="mb-1 text-label-sm uppercase tracking-wide text-muted">{g.label}</p>
                  <div className="grid grid-cols-3 gap-2">
                    {g.items.map((i) => (
                      <NavLink key={i.to} to={i.to} end={i.to === '/'} className={({ isActive }) => cn('flex flex-col items-center gap-1 rounded-md border px-2 py-3 text-center text-label-sm', isActive ? 'border-forest bg-lime text-forest' : 'border-line text-ink')}>
                        <i.icon className="h-5 w-5" /> {i.label}
                      </NavLink>
                    ))}
                  </div>
                </div>
              ))}
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </>
  );
}

/** Shown on every page that still reads src/data/mock.ts (see connectedRoutes in lib/features.ts). */
function DemoDataLabel() {
  return (
    <div role="note" data-testid="demo-data-label"
      className="mb-4 flex items-center gap-2 rounded-md border border-warn/50 bg-warn/10 px-3 py-2 text-label-md text-ink">
      <FlaskConical className="h-4 w-4 shrink-0 text-warn" />
      <span><b>Demo data – not connected yet.</b> <span className="text-muted">Nothing on this page comes from your properties.</span></span>
    </div>
  );
}

export function AppShell({ children }: { children: ReactNode }) {
  const { pathname } = useLocation();
  useEffect(() => { window.scrollTo({ top: 0 }); }, [pathname]);
  return (
    <div className="flex min-h-screen">
      <Sidebar />
      <div className="flex min-w-0 flex-1 flex-col">
        <EmergencyBanner />
        <TopBar />
        <main className="mx-auto w-full max-w-[1280px] flex-1 px-4 pb-28 pt-6 sm:px-6 lg:pb-12">
          <AnimatePresence mode="wait">
            <motion.div key={pathname} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} transition={{ duration: 0.22 }}>
              {!connectedRoutes.has(pathname) && <DemoDataLabel />}
              {children}
            </motion.div>
          </AnimatePresence>
        </main>
      </div>
      <MobileNav />
      <CommandPalette />
    </div>
  );
}
