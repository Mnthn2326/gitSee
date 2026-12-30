import { createServer, type Server } from 'node:http';
import net from 'node:net';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { WebSocket, WebSocketServer } from 'ws';
import {
  RoomCodeRateLimiter,
  attachWebSocketUpgradeHandler,
  buildAllowedOrigins,
  isAllowedWsOrigin,
} from '../../../server/wsSecurity';

function listenOnRandomPort(server: Server): Promise<number> {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      if (!addr || typeof addr === 'string') {
        reject(new Error('Expected TCP address'));
        return;
      }
      resolve(addr.port);
    });
  });
}

function sendRawUpgrade(port: number, origin?: string, target = '/ws'): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    let data = '';
    socket.setEncoding('utf8');
    socket.setTimeout(1000, () => {
      socket.destroy();
      resolve(data);
    });
    const headers = [
      `GET ${target} HTTP/1.1`,
      `Host: 127.0.0.1:${port}`,
      'Upgrade: websocket',
      'Connection: Upgrade',
      'Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==',
      'Sec-WebSocket-Version: 13',
      ...(origin ? [`Origin: ${origin}`] : []),
      '',
      '',
    ].join('\r\n');
    socket.on('connect', () => socket.write(headers));
    socket.on('data', (chunk) => {
      data += chunk;
      if (data.includes('\r\n\r\n')) {
        socket.end();
      }
    });
    socket.on('end', () => resolve(data));
    socket.on('error', reject);
  });
}

describe('buildAllowedOrigins & isAllowedWsOrigin', () => {
  it('allows exact loopback and LAN origins for the bound port only', () => {
    const allowed = buildAllowedOrigins(3000, ['192.168.1.42']);
    expect(isAllowedWsOrigin('http://localhost:3000', allowed)).toBe(true);
    expect(isAllowedWsOrigin('http://127.0.0.1:3000', allowed)).toBe(true);
    expect(isAllowedWsOrigin('http://[::1]:3000', allowed)).toBe(true);
    expect(isAllowedWsOrigin('http://192.168.1.42:3000', allowed)).toBe(true);

    expect(isAllowedWsOrigin(undefined, allowed)).toBe(false);
    expect(isAllowedWsOrigin('', allowed)).toBe(false);
    expect(isAllowedWsOrigin('http://evil.example:3000', allowed)).toBe(false);
    expect(isAllowedWsOrigin('http://localhost:4000', allowed)).toBe(false);
    expect(isAllowedWsOrigin('https://localhost:3000', allowed)).toBe(false);
  });
});

describe('attachWebSocketUpgradeHandler', () => {
  let server: Server;
  let wss: WebSocketServer;
  let port: number;

  beforeEach(async () => {
    server = createServer();
    wss = new WebSocketServer({ noServer: true });
    port = await listenOnRandomPort(server);
    attachWebSocketUpgradeHandler(server, wss, {
      path: '/ws',
      allowedOrigins: buildAllowedOrigins(port, ['192.168.1.10']),
    });
  });

  afterEach(async () => {
    for (const client of wss.clients) client.terminate();
    await new Promise<void>((resolve) => wss.close(() => resolve()));
    await new Promise<void>((resolve) => server.close(() => resolve()));
  });

  it('rejects WebSocket upgrade requests with missing or untrusted Origin with 403', async () => {
    const missing = await sendRawUpgrade(port);
    expect(missing).toMatch(/^HTTP\/1\.1 403 Forbidden\r\n/);

    const evil = await sendRawUpgrade(port, 'https://attacker.example');
    expect(evil).toMatch(/^HTTP\/1\.1 403 Forbidden\r\n/);
  });

  it('accepts WebSocket upgrade from an allowed origin', async () => {
    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws`, {
      headers: { Origin: `http://127.0.0.1:${port}` },
    });
    await new Promise<void>((resolve, reject) => {
      ws.once('open', () => resolve());
      ws.once('error', reject);
    });
    ws.close();
  });
});

describe('RoomCodeRateLimiter', () => {
  it('locks out after 5 unique wrong guesses, ignores duplicate consecutive wrong guess, and resets on success', () => {
    let nowMs = 0;
    const limiter = new RoomCodeRateLimiter(() => nowMs);

    for (let i = 1; i <= 4; i += 1) {
      expect(limiter.recordFailure('10.0.0.5', `BAD00${i}`).retryAfterSeconds).toBe(0);
    }
    // Duplicate of recent wrong guess should not trigger lockout
    const dup = limiter.recordFailure('10.0.0.5', 'BAD004');
    expect(dup.duplicate).toBe(true);
    expect(dup.retryAfterSeconds).toBe(0);

    // 5th unique wrong guess triggers 60s cooldown
    const fifth = limiter.recordFailure('10.0.0.5', 'BAD005');
    expect(fifth.duplicate).toBe(false);
    expect(fifth.retryAfterSeconds).toBe(60);
    expect(limiter.checkLocked('10.0.0.5')).toEqual({ locked: true, retryAfterSeconds: 60 });

    // Still locked halfway through
    nowMs = 30_000;
    expect(limiter.checkLocked('10.0.0.5')).toEqual({ locked: true, retryAfterSeconds: 30 });

    // Unlocked after 60s, and success resets counters
    nowMs = 61_000;
    expect(limiter.checkLocked('10.0.0.5')).toEqual({ locked: false });
    limiter.recordSuccess('10.0.0.5');
    expect(limiter.recordFailure('10.0.0.5', 'NEW001').retryAfterSeconds).toBe(0);
  });
});
