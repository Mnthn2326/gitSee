import { existsSync } from 'node:fs';
import { createServer } from 'node:http';
import { networkInterfaces } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { WebSocket, WebSocketServer } from 'ws';
import { createHttpRequestHandler } from './httpHandler';
import { listenOnAvailablePort } from './port';
import { MAX_WS_MESSAGE_BYTES, RoomHub } from './roomHub';
import { attachWebSocketUpgradeHandler, buildAllowedOrigins } from './wsSecurity';

const HOST = '0.0.0.0';
const PREFERRED_PORT = Number(process.env.PORT ?? 3000) || 3000;
const HEARTBEAT_INTERVAL_MS = 25_000;

const DIST_DIR = resolveDistDir();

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

async function main(): Promise<void> {
  const hub = new RoomHub();

  const server = createServer(createHttpRequestHandler({ distDir: DIST_DIR, hub }));

  const { port: boundPort, usedFallback } = await listenOnAvailablePort(
    server,
    HOST,
    PREFERRED_PORT,
  );

  const wss = new WebSocketServer({
    noServer: true,
    maxPayload: MAX_WS_MESSAGE_BYTES,
  });

  const lanIps = getLanIPv4Addresses();
  const extraOrigins = (process.env.GITSEE_ALLOWED_ORIGINS ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const allowedOrigins = buildAllowedOrigins(boundPort, lanIps, extraOrigins);

  attachWebSocketUpgradeHandler(server, wss, {
    path: '/ws',
    allowedOrigins,
  });

  const aliveMap = new WeakMap<WebSocket, boolean>();

  wss.on('connection', (ws, req) => {
    aliveMap.set(ws, true);
    ws.on('pong', () => {
      aliveMap.set(ws, true);
    });

    const clientKey = req.socket.remoteAddress ?? 'unknown';
    hub.handleConnect(ws, clientKey);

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

  const roomFragment = `/#room=${encodeURIComponent(hub.getRoomCode())}`;
  const lanUrls = lanIps.map((ip) => `http://${ip}:${boundPort}${roomFragment}`);
  const localUrl = `http://localhost:${boundPort}${roomFragment}`;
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
