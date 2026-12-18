import { readFileSync } from 'node:fs';
import type { IncomingMessage } from 'node:http';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { defineConfig, type Connect, type ServerOptions } from 'vite';
import preact from '@preact/preset-vite';
import { updateHandler } from './server/updates';
import { version, ompRepository } from './package.json';

function localPort(name: string, fallback: number) {
  const value = Number(process.env[name] ?? fallback);
  if (!Number.isInteger(value) || value < 1 || value > 65535) throw new Error(`Invalid port: ${name}`);
  return value;
}

const host = '127.0.0.1';
const port = localPort('OMP_UI_PORT', 30178);
const webPort = localPort('OMP_WEB_PORT', 30177);
if (port === webPort) throw new Error('OMP_UI_PORT and OMP_WEB_PORT must be different');
const backend = `http://${host}:${webPort}`;

function localRequest(req: IncomingMessage) {
  const { host: authority, origin, 'sec-fetch-site': site } = req.headers;
  return authority === `${host}:${port}` && (!site || site === 'same-origin')
    && (origin ? origin === `http://${authority}` : req.method === 'GET');
}

function serveConfig({ middlewares }: { middlewares: Connect.Server }, development: boolean) {
  const workspace = resolve(process.env.OMP_UI_WORKSPACE || fileURLToPath(new URL('.', import.meta.url)));
  const repository = process.env.OMP_UI_REPOSITORY ?? ompRepository;
  const base = process.env.OMP_UI_INSTALL_DIR;
  const update = updateHandler(repository, version, base);
  const config = JSON.stringify({
    app: 'omp-chat', workspace, ompUrl: backend, version, updates: !!repository, managed: !!base, development,
  });
  middlewares.use((req, res, next) => {
    if (req.url !== '/omp-config.json' && req.url !== '/omp-update') return next();
    if (!localRequest(req)) {
      res.writeHead(403).end();
      return;
    }
    if (req.url === '/omp-update') {
      void update(req, res);
      return;
    }
    if (req.method !== 'GET') {
      res.writeHead(403).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin',
    }).end(config);
  });
}

const routes: Record<string, RegExp> = {
  GET: /^\/api\/(?:models|web-settings|events|projects|cwd\/browse|provider-usage|agent\/[\w-]+|sessions(?:\/[\w-]+\/context)?)$/,
  POST: /^\/api\/(?:events|agent\/[\w-]+|projects|notifications\/presence)$/,
  PUT: /^\/api\/web-settings$/,
  PATCH: /^\/api\/(?:projects|sessions\/[\w-]+)$/,
  DELETE: /^\/api\/sessions\/[\w-]+$/,
};

// Ship just the glyph coordinates, not the full emoji catalogue.
type Glyph = { unified: string; non_qualified?: string; sheet_x: number; sheet_y: number; has_img_apple: boolean };
function emojiIndex() {
  const data: (Glyph & { skin_variations?: Record<string, Glyph> })[] = JSON.parse(
    readFileSync(new URL('./node_modules/emoji-datasource-apple/emoji.json', import.meta.url), 'utf8'),
  );
  const points: Record<string, [number, number]> = {};
  let size = 0;
  function add(glyph: Glyph) {
    const { sheet_x: x, sheet_y: y } = glyph;
    size = Math.max(size, x + 1, y + 1);
    if (!glyph.has_img_apple) return;
    for (const sequence of [glyph.unified, glyph.non_qualified]) {
      if (sequence) points[String.fromCodePoint(...sequence.split('-').map(code => parseInt(code, 16)))] = [x, y];
    }
  }
  for (const glyph of data) {
    add(glyph);
    if (glyph.skin_variations) Object.values(glyph.skin_variations).forEach(add);
  }
  return { size, points };
}

const server: ServerOptions = {
  host, port, strictPort: true, cors: false,
  headers: {
    'Content-Security-Policy': "frame-ancestors 'none'; img-src 'self' data: blob:; object-src 'none'; base-uri 'none'",
    'Referrer-Policy': 'no-referrer',
  },
  proxy: {
    '/api/': {
      target: backend,
      changeOrigin: true,
      // OMP can run local commands. Only forward same-origin browser requests.
      bypass(req) {
        const path = req.url!.split('?')[0];
        if (!localRequest(req) || !routes[req.method!]?.test(path)) return false;
        if (req.headers.origin) req.headers.origin = backend;
      },
    },
  },
};

export default defineConfig({
  plugins: [
    preact(),
    {
      name: 'local-omp-config',
      configureServer(server) { serveConfig(server, true); },
      configurePreviewServer(server) { serveConfig(server, false); },
    },
  ],
  envDir: false,
  resolve: { alias: { '@': fileURLToPath(new URL('./src', import.meta.url)) } },
  define: { __APPLE_EMOJI__: JSON.stringify(emojiIndex()) },
  server,
  preview: { host, port, strictPort: true, cors: false, headers: server.headers, proxy: server.proxy },
});
