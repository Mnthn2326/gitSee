import type { RoomMessage } from '../engine/room';
import { sanitizeRoomCode, validateRoomMessage } from '../engine/sanitize';
import type { JoinedMessage, ServerToClientMessage, WelcomeMessage } from './protocol';

export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'offline';

export interface RoomTransport {
  send(message: RoomMessage): void;
  subscribe(listener: (message: RoomMessage) => void): () => void;
  close(): void;
}

export interface WebSocketTransportHandlers {
  onWelcome?: (message: WelcomeMessage) => void;
  onJoined?: (message: JoinedMessage) => void;
  onServerError?: (message: string) => void;
  onConnectionChange?: (state: ConnectionState) => void;
  onReconnect?: () => void;
}

export interface WebSocketRoomTransport extends RoomTransport {
  isOpen(): boolean;
}

/**
 * Deterministic in-memory transport for Vitest and local multi-player simulation.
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
  const normalized = sanitizeRoomCode(roomCode) ?? roomCode.toUpperCase();
  const channelName = `gitsee-room-${normalized}`;
  const storageKey = `gitsee-msg-${normalized}`;
  const listeners = new Set<(message: RoomMessage) => void>();
  let closed = false;

  const dispatch = (raw: unknown) => {
    if (closed) return;
    const valid = validateRoomMessage(raw);
    if (!valid || valid.roomCode !== normalized) return;
    for (const fn of listeners) {
      fn(valid);
    }
  };

  let channel: BroadcastChannel | null = null;
  if (typeof BroadcastChannel !== 'undefined') {
    channel = new BroadcastChannel(channelName);
    channel.onmessage = (event) => {
      dispatch(event.data);
    };
  }

  const onStorage = (event: StorageEvent) => {
    if (event.key !== storageKey || !event.newValue) return;
    try {
      const parsed = JSON.parse(event.newValue) as { payload: unknown };
      dispatch(parsed.payload);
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

/**
 * Local Node WebSocket room transport with automatic reconnection over plain HTTP/WS or HTTPS/WSS.
 */
export function createWebSocketTransport(
  handlers: WebSocketTransportHandlers = {},
): WebSocketRoomTransport {
  const listeners = new Set<(message: RoomMessage) => void>();
  let socket: WebSocket | null = null;
  let closed = false;
  let reconnectTimer: number | null = null;
  let attempt = 0;
  let hasConnectedOnce = false;
  const pendingQueue: RoomMessage[] = [];

  const getWsUrl = () => {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    return `${protocol}//${window.location.host}/ws`;
  };

  const clearReconnectTimer = () => {
    if (reconnectTimer !== null && typeof window !== 'undefined') {
      window.clearTimeout(reconnectTimer);
      reconnectTimer = null;
    }
  };

  const scheduleReconnect = () => {
    if (closed || typeof window === 'undefined') return;
    clearReconnectTimer();
    handlers.onConnectionChange?.('reconnecting');
    const delayMs = Math.min(4000, 500 * Math.pow(2, attempt));
    attempt += 1;
    reconnectTimer = window.setTimeout(() => {
      reconnectTimer = null;
      connect();
    }, delayMs);
  };

  const connect = () => {
    if (closed || typeof window === 'undefined' || typeof WebSocket === 'undefined') {
      handlers.onConnectionChange?.('offline');
      return;
    }
    handlers.onConnectionChange?.(hasConnectedOnce ? 'reconnecting' : 'connecting');

    let ws: WebSocket;
    try {
      ws = new WebSocket(getWsUrl());
    } catch {
      scheduleReconnect();
      return;
    }
    socket = ws;

    ws.onopen = () => {
      if (closed || socket !== ws) {
        ws.close();
        return;
      }
      const isReconnect = hasConnectedOnce;
      hasConnectedOnce = true;
      attempt = 0;
      handlers.onConnectionChange?.('connected');

      // Flush messages queued while connecting/reconnecting
      while (pendingQueue.length > 0 && ws.readyState === WebSocket.OPEN) {
        const next = pendingQueue.shift();
        if (next) ws.send(JSON.stringify(next));
      }

      if (isReconnect) {
        handlers.onReconnect?.();
      }
    };

    ws.onmessage = (event) => {
      if (closed || typeof event.data !== 'string') return;
      let parsed: unknown;
      try {
        parsed = JSON.parse(event.data);
      } catch {
        return;
      }
      if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return;
      const msg = parsed as Partial<ServerToClientMessage>;

      if (msg.type === 'WELCOME') {
        if (typeof msg.roomCode === 'string' && msg.room) {
          handlers.onWelcome?.(msg as WelcomeMessage);
        }
        return;
      }

      if (msg.type === 'JOINED') {
        if (typeof msg.roomCode === 'string' && msg.player && msg.room) {
          handlers.onJoined?.(msg as JoinedMessage);
        }
        return;
      }

      if (msg.type === 'SERVER_ERROR') {
        if (typeof msg.message === 'string') {
          handlers.onServerError?.(msg.message);
        }
        return;
      }

      const valid = validateRoomMessage(parsed);
      if (!valid) return;
      for (const fn of listeners) {
        fn(valid);
      }
    };

    ws.onclose = () => {
      if (socket === ws) socket = null;
      if (!closed) {
        scheduleReconnect();
      } else {
        handlers.onConnectionChange?.('offline');
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  };

  connect();

  return {
    send(message) {
      if (closed) return;
      if (socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify(message));
      } else if (pendingQueue.length < 20) {
        pendingQueue.push(message);
      }
    },
    subscribe(listener) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    isOpen() {
      return Boolean(socket && socket.readyState === WebSocket.OPEN);
    },
    close() {
      closed = true;
      clearReconnectTimer();
      listeners.clear();
      pendingQueue.length = 0;
      if (socket) {
        const current = socket;
        socket = null;
        current.close();
      }
    },
  };
}
