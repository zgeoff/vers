import type { SendPortCall } from './ports/types';

export interface PagePlayer {
  readonly accountID: string;
  readonly sessionID: null;
}

export interface AccountMessage {
  readonly kind: 'account';
  readonly accountID: string;
}

export interface GamePeer {
  readonly accountID: string;
  readonly send: SendPortCall;
}

export type SaveCalls = Readonly<Record<string, (sent: unknown) => Promise<unknown>>>;
