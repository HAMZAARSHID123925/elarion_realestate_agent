import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { fileURLToPath, URL } from 'node:url';

// Rule: no API key or secret may live in a VITE_ variable — those are inlined into the
// browser bundle. Fail fast if one looks like a secret.
const SECRET_LIKE = /(KEY|SECRET|TOKEN|PASSWORD|PASSWD|CREDENTIAL|PRIVATE|DATABASE_URL)/i;

export default defineConfig(({ mode }) => {
  // Third argument '' loads every variable from .env files for use in this config only.
  // Only VITE_* variables are ever exposed to the browser, and none of those may be secrets.
  const env = { ...loadEnv(mode, process.cwd(), ''), ...process.env };

  const leaked = Object.keys(env).filter((k) => k.startsWith('VITE_') && SECRET_LIKE.test(k));
  if (leaked.length) {
    throw new Error(
      `Refusing to start: ${leaked.join(', ')} looks like a secret in a VITE_ variable, ` +
        'which would ship to the browser. Log in through the dashboard instead.',
    );
  }

  const target = (env.FASTAPI_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');

  type ProxyRes = { headersSent?: boolean; writeHead?: (code: number, headers: Record<string, string>) => void; end?: (body: string) => void };
  type Proxy = {
    on(e: 'error', fn: (err: Error, req: unknown, res: ProxyRes) => void): void;
  };

  const proxyRoute = {
    target,
    changeOrigin: true,
    configure: (proxy: Proxy) => {
      // Backend down: answer 502 with a marker header instead of Vite's default bare 500,
      // so the UI can say "Could not reach the backend" rather than "Backend returned 500".
      proxy.on('error', (err, _req, res) => {
        if (!res || res.headersSent || !res.writeHead || !res.end) return;
        res.writeHead(502, { 'Content-Type': 'application/json', 'X-Proxy-Error': 'backend-unreachable' });
        res.end(JSON.stringify({ detail: `FastAPI is not reachable at ${target} (${err.message})` }));
      });
      // P10-1: the proxy no longer adds an API key. Every request carries the logged-in
      // user's token, so the role checks apply in development exactly as in production.
    },
  };

  return {
    plugins: [react()],
    base: './',
    resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
    build: { chunkSizeWarningLimit: 900 },
    server: {
      proxy: {
        '/api': proxyRoute,
        '/health': proxyRoute,
      },
    },
  };
});
