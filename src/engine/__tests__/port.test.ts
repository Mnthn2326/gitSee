import { createServer, type Server } from 'node:http';
import { afterEach, describe, expect, it } from 'vitest';
import { listenOnAvailablePort } from '../../../server/port';

const openServers: Server[] = [];

function track(server: Server): Server {
  openServers.push(server);
  return server;
}

afterEach(async () => {
  await Promise.all(
    openServers.splice(0).map(
      (server) =>
        new Promise<void>((resolve) => {
          server.close(() => resolve());
        }),
    ),
  );
});

describe('listenOnAvailablePort', () => {
  it('binds to the preferred port when free', async () => {
    const probe = track(createServer());
    const { port } = await listenOnAvailablePort(probe, '127.0.0.1', 0);
    await new Promise<void>((resolve) => probe.close(() => resolve()));
    openServers.pop();

    const server = track(createServer());
    const result = await listenOnAvailablePort(server, '127.0.0.1', port, 5);
    expect(result.port).toBe(port);
    expect(result.usedFallback).toBe(false);
  });

  it('picks the next free port automatically when the preferred port is busy', async () => {
    const blocker = track(createServer());
    const { port: busyPort } = await listenOnAvailablePort(blocker, '127.0.0.1', 0);

    const server = track(createServer());
    const result = await listenOnAvailablePort(server, '127.0.0.1', busyPort, 5);
    expect(result.usedFallback).toBe(true);
    expect(result.port).not.toBe(busyPort);
    expect(result.port).toBeGreaterThan(0);
  });
});
