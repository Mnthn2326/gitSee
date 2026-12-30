export interface SavedPlayerSession {
  playerId: string;
  name: string;
  color: string;
  avatar: string;
  roomCode: string;
  sessionToken?: string;
}

const SESSION_STORAGE_KEY = 'gitsee-player-session';

/**
 * Generates a short random identifier that works on both HTTPS and plain HTTP LAN origins
 * (does not assume crypto.randomUUID exists).
 */
export function makeSafeId(length = 8): string {
  const cryptoObj = typeof globalThis !== 'undefined' ? globalThis.crypto : undefined;

  if (cryptoObj && typeof cryptoObj.randomUUID === 'function') {
    return cryptoObj.randomUUID().replace(/-/g, '').slice(0, length);
  }

  if (cryptoObj && typeof cryptoObj.getRandomValues === 'function') {
    const bytes = new Uint8Array(Math.ceil(length / 2) + 2);
    cryptoObj.getRandomValues(bytes);
    let hex = '';
    for (const b of bytes) {
      hex += b.toString(16).padStart(2, '0');
    }
    return hex.slice(0, length);
  }

  const fallback = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
  return fallback.slice(0, length);
}

/**
 * Copies text to the clipboard over HTTPS (navigator.clipboard) or plain HTTP LAN
 * origins (hidden textarea + document.execCommand('copy') fallback).
 */
export async function copyTextSafe(text: string): Promise<boolean> {
  if (typeof window === 'undefined' || typeof document === 'undefined') {
    return false;
  }

  if (
    window.isSecureContext &&
    typeof navigator !== 'undefined' &&
    navigator.clipboard &&
    typeof navigator.clipboard.writeText === 'function'
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fall through to legacy textarea copy
    }
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '-9999px';
    textarea.style.left = '-9999px';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    const ok = typeof document.execCommand === 'function' ? document.execCommand('copy') : false;
    document.body.removeChild(textarea);
    return ok;
  } catch {
    return false;
  }
}

export function loadSavedSession(): SavedPlayerSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.sessionStorage.getItem(SESSION_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SavedPlayerSession>;
    if (
      typeof parsed.playerId !== 'string' ||
      typeof parsed.name !== 'string' ||
      typeof parsed.color !== 'string' ||
      typeof parsed.avatar !== 'string' ||
      typeof parsed.roomCode !== 'string'
    ) {
      return null;
    }
    return {
      playerId: parsed.playerId,
      name: parsed.name,
      color: parsed.color,
      avatar: parsed.avatar,
      roomCode: parsed.roomCode,
      ...(typeof parsed.sessionToken === 'string' && parsed.sessionToken.length >= 32
        ? { sessionToken: parsed.sessionToken }
        : {}),
    };
  } catch {
    return null;
  }
}

export function saveSession(session: SavedPlayerSession): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

export function clearSession(): void {
  if (typeof window === 'undefined') return;
  try {
    window.sessionStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage errors
  }
}
