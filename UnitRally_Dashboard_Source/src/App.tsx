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
          <Routed />
        </StoreProvider>
      </HashRouter>
    </MotionConfig>
  );
}
