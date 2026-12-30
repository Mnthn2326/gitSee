import { readFile, stat } from 'node:fs/promises';
import type { IncomingMessage, RequestListener, ServerResponse } from 'node:http';
import path from 'node:path';
import type { RoomHub } from './roomHub';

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

export interface HttpHandlerOptions {
  distDir: string;
  hub: Pick<RoomHub, 'getRoomInfo' | 'getRoomCode'>;
}

function setSecurityHeaders(res: ServerResponse): void {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
}

const FIXED_BASE_URL = 'http://localhost';

function sendPlainError(res: ServerResponse, statusCode: number, message: string): void {
  if (res.writableEnded || res.destroyed) return;
  if (!res.headersSent) {
    res.writeHead(statusCode, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(message);
    return;
  }
  res.end();
}

export async function serveStatic(
  req: IncomingMessage,
  res: ServerResponse,
  distDir: string,
): Promise<void> {
  let reqUrl: URL;
  try {
    reqUrl = new URL(req.url ?? '/', FIXED_BASE_URL);
  } catch {
    sendPlainError(res, 400, 'Bad Request');
    return;
  }

  let decodedPath: string;
  try {
    decodedPath = decodeURIComponent(reqUrl.pathname);
  } catch {
    sendPlainError(res, 400, 'Bad Request');
    return;
  }

  const relative = decodedPath === '/' ? 'index.html' : decodedPath.replace(/^\/+/, '');
  let targetPath = path.resolve(distDir, relative);

  // Strict path traversal protection
  if (targetPath !== distDir && !targetPath.startsWith(`${distDir}${path.sep}`)) {
    sendPlainError(res, 403, 'Forbidden');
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
      targetPath = path.join(distDir, 'index.html');
    } else {
      sendPlainError(res, 404, 'Not Found');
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
    sendPlainError(
      res,
      404,
      'Built app not found in dist/. Run "npm run build" before starting the server.',
    );
  }
}

export function createHttpRequestHandler({ distDir, hub }: HttpHandlerOptions): RequestListener {
  return (req, res) => {
    try {
      setSecurityHeaders(res);
      const method = req.method ?? 'GET';
      const urlPath = (req.url ?? '/').split('?')[0];

      if (urlPath === '/api/room' && method === 'GET') {
        const body = JSON.stringify(hub.getRoomInfo());
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(body);
        return;
      }

      if (urlPath === '/api/health' && method === 'GET') {
        const body = JSON.stringify({ ok: true, roomCode: hub.getRoomCode() });
        res.writeHead(200, {
          'Content-Type': 'application/json; charset=utf-8',
          'Cache-Control': 'no-store',
        });
        res.end(body);
        return;
      }

      if (method !== 'GET' && method !== 'HEAD') {
        sendPlainError(res, 405, 'Method Not Allowed');
        return;
      }

      void serveStatic(req, res, distDir).catch(() => {
        sendPlainError(res, 500, 'Internal Server Error');
      });
    } catch {
      sendPlainError(res, 500, 'Internal Server Error');
    }
  };
}
