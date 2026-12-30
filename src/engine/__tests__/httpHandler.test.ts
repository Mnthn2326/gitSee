import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { createHttpRequestHandler } from '../../../server/httpHandler';
import { RoomHub } from '../../../server/roomHub';

function sendRawTcpRequest(port: number, payload: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const socket = net.connect({ host: '127.0.0.1', port });
    let data = '';
    socket.setEncoding('utf8');
    socket.setTimeout(1000, () => {
      socket.destroy();
      reject(new Error('TCP request timed out (server did not respond)'));
    });
    socket.on('connect', () => {
      socket.write(payload);
    });
    socket.on('data', (chunk) => {
      data += chunk;
    });
    socket.on('end', () => resolve(data));
    socket.on('error', reject);
  });
}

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

function closeServer(server: Server): Promise<void> {
  return new Promise((resolve) => {
    server.close(() => resolve());
  });
}

describe('createHttpRequestHandler', () => {
  let distDir: string;
  let hub: RoomHub;
  let server: Server;
  let port: number;

  beforeEach(async () => {
    distDir = mkdtempSync(path.join(os.tmpdir(), 'gitsee-dist-'));
    writeFileSync(path.join(distDir, 'index.html'), '<!doctype html><html><body>GitSee</body></html>');
    hub = new RoomHub({ roomCode: 'AB12CD' });
    server = createServer(createHttpRequestHandler({ distDir, hub }));
    port = await listenOnRandomPort(server);
  });

  afterEach(async () => {
    await closeServer(server);
    hub.dispose();
    rmSync(distDir, { recursive: true, force: true });
  });

  it('serves index.html for a raw TCP request with malformed Host header "a b"', async () => {
    const response = await sendRawTcpRequest(
      port,
      'GET / HTTP/1.1\r\nHost: a b\r\nConnection: close\r\n\r\n',
    );
    expect(response).toMatch(/^HTTP\/1\.1 200 OK\r\n/);
    expect(response).toContain('GitSee');
  });

  it('rejects encoded path traversal with 403 Forbidden and never leaks parent files', async () => {
    const parentSecret = path.join(path.dirname(distDir), 'gitsee-secret.txt');
    writeFileSync(parentSecret, 'TOP_SECRET');
    try {
      const encodedSlash = await sendRawTcpRequest(
        port,
        'GET /%2e%2e%2fgitsee-secret.txt HTTP/1.1\r\nHost: a b\r\nConnection: close\r\n\r\n',
      );
      expect(encodedSlash).toMatch(/^HTTP\/1\.1 403 Forbidden\r\n/);
      expect(encodedSlash).not.toContain('TOP_SECRET');

      const encodedDots = await sendRawTcpRequest(
        port,
        'GET /%2e%2e/gitsee-secret.txt HTTP/1.1\r\nHost: a b\r\nConnection: close\r\n\r\n',
      );
      expect(encodedDots).toMatch(/^HTTP\/1\.1 (403 Forbidden|404 Not Found)\r\n/);
      expect(encodedDots).not.toContain('TOP_SECRET');
    } finally {
      rmSync(parentSecret, { force: true });
    }
  });

  it('returns 400 Bad Request for malformed percent-encoding', async () => {
    const response = await sendRawTcpRequest(
      port,
      'GET /%E0%A4%A HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n',
    );
    expect(response).toMatch(/^HTTP\/1\.1 400 Bad Request\r\n/);
  });

  it('catches synchronous errors in request handling and returns 500 without crashing', async () => {
    const handler = createHttpRequestHandler({ distDir, hub });
    const errServer = createServer((req, res) => {
      Object.defineProperty(req, 'url', {
        get() {
          throw new Error('boom sync');
        },
      });
      handler(req, res);
    });
    const errPort = await listenOnRandomPort(errServer);
    try {
      const response = await sendRawTcpRequest(
        errPort,
        'GET /api/room HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n',
      );
      expect(response).toMatch(/^HTTP\/1\.1 500 Internal Server Error\r\n/);
    } finally {
      await closeServer(errServer);
    }
  });

  it('returns 400 Bad Request when req.url cannot be parsed against fixed base URL', async () => {
    const response = await sendRawTcpRequest(
      port,
      'GET http://[invalid HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n',
    );
    expect(response).toMatch(/^HTTP\/1\.1 400 Bad Request\r\n/);
  });

  it('does not leak room code, share URL, QR code, or player count on /api/health or /api/room', async () => {
    hub.setShareInfo({
      shareUrl: 'http://192.168.1.10:3000/#room=AB12CD',
      urls: ['http://192.168.1.10:3000/#room=AB12CD'],
      qrDataUrl: 'data:image/png;base64,SECRETQR',
    });

    const health = await sendRawTcpRequest(
      port,
      'GET /api/health HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n',
    );
    expect(health).toMatch(/^HTTP\/1\.1 200 OK\r\n/);
    expect(health).not.toContain('AB12CD');
    expect(health).not.toContain('roomCode');

    const room = await sendRawTcpRequest(
      port,
      'GET /api/room HTTP/1.1\r\nHost: localhost\r\nConnection: close\r\n\r\n',
    );
    expect(room).toMatch(/^HTTP\/1\.1 200 OK\r\n/);
    expect(room).not.toContain('AB12CD');
    expect(room).not.toContain('SECRETQR');
    expect(room).not.toContain('shareUrl');
    expect(room).not.toContain('playerCount');
    expect(room).toContain('requiresRoomCode');
  });
});
