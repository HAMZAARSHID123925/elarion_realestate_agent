/**
 * P10-1: who is logged in. On load the stored token (this tab only) is checked with
 * GET /api/v1/auth/me; any 401 from the backend returns to the login page.
 * If the backend runs with login switched off (ENABLE_API_AUTH=false), /me answers
 * without a token and the dashboard opens directly as "Dev (login off)".
 */
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { ApiError, apiLogin, apiLogout, apiMe, setAuthToken, setUnauthorizedHandler, type CurrentUser } from '@/lib/api/client';

export type Role = 'viewer' | 'coordinator' | 'manager' | 'admin';
const RANK: Record<string, number> = { viewer: 1, coordinator: 2, manager: 3, admin: 4 };

export const roleLabel: Record<string, string> = {
  admin: 'Admin',
  manager: 'Manager',
  coordinator: 'Coordinator',
  viewer: 'Viewer',
  service: 'Service',
};

type AuthState =
  | { status: 'loading' }
  | { status: 'signed-out'; reason?: string }
  | { status: 'error'; message: string }
  | { status: 'signed-in'; user: CurrentUser };

type AuthContext = {
  state: AuthState;
  user: CurrentUser | null;
  login: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  retry: () => void;
  /** True when the user's role is `min` or higher. */
  can: (min: Role) => boolean;
};

const Ctx = createContext<AuthContext | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<AuthState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    setUnauthorizedHandler(() => setState({ status: 'signed-out', reason: 'Your session ended. Please log in again.' }));
    return () => setUnauthorizedHandler(null);
  }, []);

  useEffect(() => {
    let live = true;
    apiMe()
      .then((user) => live && setState({ status: 'signed-in', user }))
      .catch((e: unknown) => {
        if (!live) return;
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) setState({ status: 'signed-out' });
        else setState({ status: 'error', message: e instanceof Error ? e.message : String(e) });
      });
    return () => {
      live = false;
    };
  }, [attempt]);

  const login = useCallback(async (email: string, password: string) => {
    const token = await apiLogin(email, password);
    setAuthToken(token);
    const user = await apiMe();
    setState({ status: 'signed-in', user });
  }, []);

  const logout = useCallback(async () => {
    try {
      await apiLogout();
    } catch {
      /* the token is dropped either way */
    }
    setAuthToken(null);
    setState({ status: 'signed-out', reason: 'You have logged out.' });
  }, []);

  const value = useMemo<AuthContext>(() => {
    const user = state.status === 'signed-in' ? state.user : null;
    return {
      state,
      user,
      login,
      logout,
      retry: () => {
        setState({ status: 'loading' });
        setAttempt((n) => n + 1);
      },
      can: (min: Role) => (user ? (RANK[user.role] ?? 0) >= RANK[min] : false),
    };
  }, [state, login, logout]);

  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}

export function useAuth(): AuthContext {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error('useAuth must be used inside <AuthProvider>');
  return ctx;
}

export function displayName(user: CurrentUser): string {
  return user.name?.trim() || user.email || 'User';
}
