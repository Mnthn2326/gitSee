import type { RoomMessage, RoomPlayer, RoomState } from '../engine/room';

export interface RoomInfoPayload {
  roomCode: string;
  shareUrl: string;
  urls: string[];
  qrDataUrl: string;
  playerCount: number;
}

export interface WelcomeMessage {
  type: 'WELCOME';
  requiresRoomCode: true;
}

export interface JoinedMessage {
  type: 'JOINED';
  roomCode: string;
  player: RoomPlayer;
  sessionToken: string;
  renamedFrom?: string;
  room: RoomState;
  shareUrl?: string;
  urls?: string[];
  qrDataUrl?: string;
}

export interface ServerErrorMessage {
  type: 'SERVER_ERROR';
  message: string;
}

export type ServerToClientMessage =
  | RoomMessage
  | WelcomeMessage
  | JoinedMessage
  | ServerErrorMessage;
