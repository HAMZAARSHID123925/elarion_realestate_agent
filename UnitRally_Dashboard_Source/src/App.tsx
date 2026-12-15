import { HashRouter, Route, Routes, useLocation } from 'react-router-dom';
import { MotionConfig } from 'framer-motion';
import { Toaster } from 'sonner';
import { StoreProvider, useStore } from '@/state/store';
import { AppShell } from '@/components/layout/AppShell';
import Overview from '@/pages/Overview';
import LiveCalls from '@/pages/LiveCalls';
import Approvals from '@/pages/Approvals';
import Conversations from '@/pages/Conversations';
import Maintenance from '@/pages/Maintenance';
import RentReminders from '@/pages/RentReminders';
import Knowledge from '@/pages/Knowledge';
import Leasing from '@/pages/Leasing';
import Properties from '@/pages/Properties';
import Vendors from '@/pages/Vendors';
import Reports from '@/pages/Reports';
import Automations from '@/pages/Automations';
import Settings from '@/pages/Settings';
import Login from '@/pages/Login';
import { AuthProvider, useAuth } from '@/lib/auth';

/** P10-1: nothing of the dashboard is shown until the user is logged in. */
function Gate() {
  const { state, retry } = useAuth();
  if (state.status === 'loading') {
    return <div className="flex min-h-screen items-center justify-center bg-bg text-body-md text-muted" role="status">Loading…</div>;
  }
  if (state.status === 'error') {
    return (
      <div className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg px-4 text-center" role="alert">
        <p className="text-body-md text-ink">{state.message}</p>
        <button type="button" className="btn-primary" onClick={retry}>Retry</button>
      </div>
    );
  }
  if (state.status === 'signed-out') return <Login notice={state.reason} />;
  return <Routed />;
}

function Routed() {
  const location = useLocation();
  const { dark } = useStore();
  return (
    <>
      <AppShell>
        <Routes location={location}>
          <Route path="/" element={<Overview />} />
          <Route path="/live" element={<LiveCalls />} />
          <Route path="/approvals" element={<Approvals />} />
          <Route path="/conversations" element={<Conversations />} />
          <Route path="/maintenance" element={<Maintenance />} />
          <Route path="/rent" element={<RentReminders />} />
          <Route path="/leasing" element={<Leasing />} />
          <Route path="/properties" element={<Properties />} />
          <Route path="/vendors" element={<Vendors />} />
          <Route path="/reports" element={<Reports />} />
          <Route path="/automations" element={<Automations />} />
          <Route path="/knowledge" element={<Knowledge />} />
          <Route path="/settings" element={<Settings />} />
          <Route path="*" element={<Overview />} />
        </Routes>
      </AppShell>
      <Toaster position="bottom-right" theme={dark ? 'dark' : 'light'} richColors closeButton
        toastOptions={{ style: { fontFamily: 'Inter, sans-serif', borderRadius: 12 } }} offset={20} />
    </>
  );
}

export default function App() {
  return (
    <MotionConfig reducedMotion="user">
      <HashRouter>
        <StoreProvider>
          <AuthProvider>
            <Gate />
          </AuthProvider>
        </StoreProvider>
      </HashRouter>
    </MotionConfig>
  );
}
