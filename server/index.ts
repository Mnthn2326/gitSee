import { existsSync } from 'node:fs';
import { readFile, stat } from 'node:fs/promises';
import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { WebSocket, WebSocketServer } from 'ws';
import { listenOnAvailablePort } from './port';
import { MAX_WS_MESSAGE_BYTES, RoomHub } from './roomHub';

const HOST = '0.0.0.0';
const PREFERRED_PORT = Number(process.env.PORT ?? 3000) || 3000;
const HEARTBEAT_INTERVAL_MS = 25_000;

const DIST_DIR = resolveDistDir();

const MIME_TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
};

function resolveDistDir(): string {
  const here = path.dirname(fileURLToPath(import.meta.url));
  const candidates = [
    path.resolve(here, '../dist'),
    path.resolve(process.cwd(), 'dist'),
  ];
  for (const candidate of candidates) {
    if (existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  return candidates[0];
}

function getLanIPv4Addresses(): string[] {
  const nets = networkInterfaces();
  const privateIps: string[] = [];
  const otherIps: string[] = [];

  for (const entries of Object.values(nets)) {
    if (!entries) continue;
    for (const net of entries) {
      if (net.family !== 'IPv4' || net.internal) continue;
      if (
        net.address.startsWith('192.168.') ||
        net.address.startsWith('10.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(net.address)
      ) {
        privateIps.push(net.address);
      } else {
        otherIps.push(net.address);
      }
    }
  }

  return [...new Set([...privateIps, ...otherIps])];
}

function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
}

async function serveStatic(req: IncomingMessage, res: ServerResponse): Promise<void> {
  const reqUrl = new URL(req.url ?? '/', `http://${req.headers.host ?? 'localhost'}`);
  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(reqUrl.pathname);
  } catch {
    res.writeHead(400, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Bad Request');
    return;
  }

  const relative = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  let targetPath = path.resolve(DIST_DIR, relative);

  // Strict path traversal protection
  if (targetPath !== DIST_DIR && !targetPath.startsWith(`${DIST_DIR}${path.sep}`)) {
    res.writeHead(403, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end('Forbidden');
    return;
  }

  try {
    const info = await stat(targetPath);
    if (info.isDirectory()) {
      targetPath = path.join(targetPath, 'index.html');
    }
  } catch {
    // SPA fallback for client routes without a file extension
    if (!path.extname(relative)) {
      targetPath = path.join(DIST_DIR, 'index.html');
    } else {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not Found');
      return;
    }
  }

  try {
    const body = await readFile(targetPath);
    const ext = path.extname(targetPath).toLowerCase();
    const contentType = MIME_TYPES[ext] ?? 'application/octet-stream';
    const isHtml = ext === '.html';
    const isAsset = decodedPath.startsWith('/assets/');
    res.writeHead(200, {
      'Content-Type': contentType,
      'Cache-Control': isHtml
        ? 'no-cache'
        : isAsset
          ? 'public, max-age=31536000, immutable'
          : 'public, max-age=3600',
    });
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch {
    res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(
      'Built app not found in dist/. Run "npm run build" before starting the server.',
    );
  }
}

async function main(): Promise<void> {
  const hub = new RoomHub();

  const server = createServer((req, res) => {
    setSecurityHeaders(res);
    const method = req.method ?? 'GET';
    const urlPath = (req.url ?? '/').split('?')[0];

    if (urlPath === '/api/room' && method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify(hub.getRoomInfo()));
      return;
    }

    if (urlPath === '/api/health' && method === 'GET') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'no-store',
      });
      res.end(JSON.stringify({ ok: true, roomCode: hub.getRoomCode() }));
      return;
    }

    if (method !== 'GET' && method !== 'HEAD') {
      res.writeHead(405, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Method Not Allowed');
      return;
    }

    void serveStatic(req, res);
  });

  const { port: boundPort, usedFallback } = await listenOnAvailablePort(
    server,
    HOST,
    PREFERRED_PORT,
  );

  const wss = new WebSocketServer({
    server,
    path: '/ws',
    maxPayload: MAX_WS_MESSAGE_BYTES,
  });

  const aliveMap = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws) => {
    aliveMap.set(ws, true);
    ws.on('pong', () => {
      aliveMap.set(ws, true);
    });

    hub.handleConnect(ws);

    ws.on('message', (data) => {
      if (typeof data === 'string' || Buffer.isBuffer(data)) {
        hub.handleRawMessage(ws, data);
      } else if (Array.isArray(data)) {
        hub.handleRawMessage(ws, Buffer.concat(data));
      } else {
        hub.handleRawMessage(ws, Buffer.from(data));
      }
    });

    ws.on('close', () => {
      hub.handleDisconnect(ws);
    });

    ws.on('error', () => {
      hub.handleDisconnect(ws);
    });
  });

  const heartbeat = setInterval(() => {
    for (const ws of wss.clients) {
      if (!aliveMap.get(ws)) {
        ws.terminate();
        continue;
      }
      aliveMap.set(ws, false);
      ws.ping();
    }
  }, HEARTBEAT_INTERVAL_MS);

  const lanIps = getLanIPv4Addresses();
  const lanUrls = lanIps.map((ip) => `http://${ip}:${boundPort}`);
  const localUrl = `http://localhost:${boundPort}`;
  const shareUrl = lanUrls[0] ?? localUrl;
  const allUrls = [...lanUrls, localUrl];

  const qrDataUrl = await QRCode.toDataURL(shareUrl, {
    width: 240,
    margin: 2,
    errorCorrectionLevel: 'M',
    color: {
      dark: '#182230',
      light: '#FFFFFF',
    },
  });

  hub.setShareInfo({
    shareUrl,
    urls: allUrls,
    qrDataUrl,
  });

  const qrTerminal = await QRCode.toString(shareUrl, {
    type: 'terminal',
    small: true,
  });

  console.log('');
  console.log('┌───────────────────────────────────────────┐');
  console.log('│   GitSee Local Multiplayer Server Ready   │');
  console.log('└───────────────────────────────────────────┘');
  if (usedFallback) {
    console.log(`  Port note : ${PREFERRED_PORT} was busy, using ${boundPort} instead`);
  }
  console.log(`  Room code : ${hub.getRoomCode()}`);
  console.log(`  Local     : ${localUrl}`);
  if (lanUrls.length > 0) {
    for (const u of lanUrls) {
      console.log(`  LAN       : ${u}`);
    }
  } else {
    console.log('  LAN       : (no external IPv4 interface detected)');
  }
  console.log('');
  console.log('  Scan to join on a phone or tablet:');
  console.log(qrTerminal);

  const shutdown = () => {
    clearInterval(heartbeat);
    hub.dispose();
    wss.close();
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 2000).unref();
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start GitSee server:', err);
  process.exit(1);
});
