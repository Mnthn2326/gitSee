import type { RoomMessage } from '../engine/room';

export interface RoomTransport {
  send(message: RoomMessage): void;
  subscribe(listener: (message: RoomMessage) => void): () => void;
  close(): void;
}

/**
 * Deterministic in-memory transport for Vitest and local multi-player simulation.
 * Swap with a Firebase adapter implementing the same `RoomTransport` interface.
 */
export function createMemoryRoomHub() {
  const listeners = new Set<(message: RoomMessage) => void>();

  function connect(): RoomTransport {
    let closed = false;
    const myListeners = new Set<(message: RoomMessage) => void>();

    const relay = (message: RoomMessage) => {
      if (closed) return;
      for (const fn of myListeners) {
        fn(message);
      }
    };
    listeners.add(relay);

    return {
      send(message) {
        if (closed) return;
        for (const fn of listeners) {
          if (fn !== relay) {
            fn(message);
          }
        }
      },
      subscribe(listener) {
        myListeners.add(listener);
        return () => {
          myListeners.delete(listener);
        };
      },
      close() {
        closed = true;
        myListeners.clear();
        listeners.delete(relay);
      },
    };
  }

  return { connect };
}

/**
 * Cross-tab real-time room transport using BroadcastChannel (with localStorage fallback).
 * Works across 3+ browser tabs at localhost:5173 with zero external credentials.
 */
export function createBroadcastTransport(roomCode: string): RoomTransport {
  const normalized = roomCode.toUpperCase();
  const channelName = `git-crew-room-${normalized}`;
  const storageKey = `git-crew-msg-${normalized}`;
  const listeners = new Set<(message: RoomMessage) => void>();
  let closed = false;

  const dispatch = (message: RoomMessage) => {
    if (closed) return;
    for (const fn of listeners) {
      fn(message);
    }
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(channelName);
    channel.onmessage = (event) => {
      const msg = event.data as RoomMessage | undefined;
      if (msg && msg.roomCode?.toUpperCase() === normalized) {
        dispatch(msg);
      }
    };
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== storageKey || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as { payload: RoomMessage };
      if (parsed.payload && parsed.payload.roomCode?.toUpperCase() === normalized) {
        dispatch(parsed.payload);
      }
    } catch {
      // Ignore malformed storage payloads
    }
  };

  if (typeof window !== 'undefined') {
    window.addEventListener('storage', onStorage);
  }

  return {
    send(message) {
      if (closed) return;
      if (channel) {
        channel.postMessage(message);
      } else if (typeof window !== 'undefined') {
        try {
          window.localStorage.setItem(
            storageKey,
            JSON.stringify({ nonce: `${Date.now()}-${Math.random()}`, payload: message }),
          );
        } catch {
          // Ignore quota errors
        }
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    close() {
      closed = true;
      listeners.clear();
      channel?.close();
      if (typeof window !== 'undefined') {
        window.removeEventListener('storage', onStorage);
      }
    },
  };
}
