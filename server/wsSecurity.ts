import type { Server } from 'node:http';
import type { WebSocketServer } from 'ws';

const FIXED_BASE_URL = 'http://localhost';
const MAX_TRACKED_DUPLICATE_CODES = 5;
const DUPLICATE_RESET_MS = 5 * 60_000;
const LOCKOUT_SCHEDULE_SECONDS = [60, 300, 900, 1800] as const;

export function buildAllowedOrigins(
  port: number,
  lanIps: string[],
  extraOrigins: string[] = [],
): Set<string> {
  const allowed = new Set<string>([
    `http://localhost:${port}`,
    `http://127.0.0.1:${port}`,
    `http://[::1]:${port}`,
  ]);

  for (const ip of lanIps) {
    allowed.add(`http://${ip}:${port}`);
  }

  for (const raw of extraOrigins) {
    const trimmed = raw.trim().replace(/\/+$/, '');
    if (trimmed) {
      allowed.add(trimmed);
    }
  }

  return allowed;
}

export function isAllowedWsOrigin(
  origin: string | undefined,
  allowedOrigins: ReadonlySet<string>,
): boolean {
  if (!origin) return false;
  return allowedOrigins.has(origin);
}

export interface UpgradeHandlerOptions {
  path: string;
  allowedOrigins: ReadonlySet<string>;
}

/**
 * Attaches an explicit HTTP Upgrade handler for WebSocket connections using `noServer: true`.
 * Strictly validates the `Origin` header before completing the handshake and protects
 * against unhandled socket error crashes.
 */
export function attachWebSocketUpgradeHandler(
  server: Server,
  wss: WebSocketServer,
  options: UpgradeHandlerOptions,
): void {
  server.on('upgrade', (req, socket, head) => {
    // Node drops its default socket error handler on `upgrade`; prevent unhandled ECONNRESET crashes.
    socket.on('error', () => {});

    let pathname: string;
    try {
      pathname = new URL(req.url ?? '/', FIXED_BASE_URL).pathname;
    } catch {
      socket.end('HTTP/1.1 400 Bad Request\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }

    if (pathname !== options.path) {
      socket.end('HTTP/1.1 404 Not Found\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }

    const origin = req.headers.origin;
    if (!isAllowedWsOrigin(origin, options.allowedOrigins)) {
      socket.end('HTTP/1.1 403 Forbidden\r\nConnection: close\r\nContent-Length: 0\r\n\r\n');
      return;
    }

    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit('connection', ws, req);
    });
  });
}

interface FailureRecord {
  uniqueWrongCount: number;
  recentCodes: string[];
  lastWrongAt: number;
  lockoutUntil: number;
}

/**
 * Per-client stepped backoff rate limiter for wrong room-code guesses.
 * Ignores duplicate consecutive guesses of the same wrong code (up to 5 tracked)
 * so honest repeated submissions of a single typo do not cause extra lockouts.
 */
export class RoomCodeRateLimiter {
  private readonly records = new Map<string, FailureRecord>();
  private readonly now: () => number;

  constructor(now: () => number = () => Date.now()) {
    this.now = now;
  }

  checkLocked(key: string): { locked: false } | { locked: true; retryAfterSeconds: number } {
    const rec = this.records.get(key);
    if (!rec) return { locked: false };
    const current = this.now();
    if (rec.lockoutUntil > current) {
      return {
        locked: true,
        retryAfterSeconds: Math.max(1, Math.ceil((rec.lockoutUntil - current) / 1000)),
      };
    }
    return { locked: false };
  }

  recordFailure(
    key: string,
    attemptedCode: string,
  ): { retryAfterSeconds: number; duplicate: boolean } {
    const current = this.now();
    const normalized = attemptedCode.trim().toUpperCase();
    let rec = this.records.get(key);

    if (!rec) {
      rec = {
        uniqueWrongCount: 0,
        recentCodes: [],
        lastWrongAt: current,
        lockoutUntil: 0,
      };
      this.records.set(key, rec);
    } else if (current - rec.lastWrongAt > DUPLICATE_RESET_MS) {
      rec.recentCodes = [];
    }

    rec.lastWrongAt = current;

    if (rec.recentCodes.includes(normalized)) {
      const remaining =
        rec.lockoutUntil > current
          ? Math.max(1, Math.ceil((rec.lockoutUntil - current) / 1000))
          : 0;
      return { retryAfterSeconds: remaining, duplicate: true };
    }

    rec.recentCodes.push(normalized);
    if (rec.recentCodes.length > MAX_TRACKED_DUPLICATE_CODES) {
      rec.recentCodes.shift();
    }
    rec.uniqueWrongCount += 1;

    if (rec.uniqueWrongCount < 5) {
      return { retryAfterSeconds: 0, duplicate: false };
    }

    const scheduleIdx = Math.min(
      LOCKOUT_SCHEDULE_SECONDS.length - 1,
      rec.uniqueWrongCount - 5,
    );
    const cooldownSeconds = LOCKOUT_SCHEDULE_SECONDS[scheduleIdx];
    rec.lockoutUntil = current + cooldownSeconds * 1000;
    return { retryAfterSeconds: cooldownSeconds, duplicate: false };
  }

  recordSuccess(key: string): void {
    this.records.delete(key);
  }

  clear(): void {
    this.records.clear();
  }
}
