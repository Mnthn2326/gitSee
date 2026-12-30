import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';

export interface ListenResult {
  port: number;
  usedFallback: boolean;
}

function tryListen(server: Server, host: string, port: number): Promise<number> {
  return new Promise((resolve, reject) => {
    const onError = (err: NodeJS.ErrnoException) => {
      server.removeListener('listening', onListening);
      reject(err);
    };
    const onListening = () => {
      server.removeListener('error', onError);
      const addr = server.address() as AddressInfo | null;
      resolve(addr?.port ?? port);
    };
    server.once('error', onError);
    server.once('listening', onListening);
    server.listen(port, host);
  });
}

/**
 * Listens on preferredPort; if it is already in use (EADDRINUSE), tries subsequent ports
 * and finally falls back to an OS-assigned free port (0).
 */
export async function listenOnAvailablePort(
  server: Server,
  host: string,
  preferredPort: number,
  maxAttempts = 20,
): Promise<ListenResult> {
  const startPort = Number.isInteger(preferredPort) && preferredPort >= 0 ? preferredPort : 3000;

  if (startPort === 0) {
    const port = await tryListen(server, host, 0);
    return { port, usedFallback: false };
  }

  for (let offset = 0; offset < maxAttempts; offset += 1) {
    const candidate = startPort + offset;
    if (candidate > 65535) break;
    try {
      const boundPort = await tryListen(server, host, candidate);
      return { port: boundPort, usedFallback: boundPort !== startPort };
    } catch (err) {
      const code = (err as NodeJS.ErrnoException).code;
      if (code !== 'EADDRINUSE') {
        throw err;
      }
    }
  }

  const boundPort = await tryListen(server, host, 0);
  return { port: boundPort, usedFallback: true };
}
