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
        'which would ship to the browser. Use FASTAPI_API_KEY (dev proxy only) or the JWT login instead.',
    );
  }

  const target = (env.FASTAPI_URL || 'http://127.0.0.1:8080').replace(/\/+$/, '');
  const devApiKey = env.FASTAPI_API_KEY; // server-side (Node) only; added by the dev proxy

  type ProxyReq = { setHeader: (k: string, v: string) => void; getHeader: (k: string) => unknown };
  type ProxyRes = { headersSent?: boolean; writeHead?: (code: number, headers: Record<string, string>) => void; end?: (body: string) => void };
  type Proxy = {
    on(e: 'proxyReq', fn: (req: ProxyReq) => void): void;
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
      if (!devApiKey) return;
      proxy.on('proxyReq', (req) => {
        // Never override a real user token once JWT login exists.
        if (!req.getHeader('authorization')) req.setHeader('X-API-Key', devApiKey);
      });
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
