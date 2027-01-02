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

export type PageAnswer<Value> =
  | { readonly kind: 'answered'; readonly value: Value }
  | { readonly kind: 'no-answer' | 'not-found' | 'session-expired' };

export type PageClient<Calls> = {
  readonly [Name in keyof Calls]: Calls[Name] extends (
    player: infer _Player,
    ...args: infer Args
  ) => Promise<infer Value>
    ? (...args: Args) => Promise<PageAnswer<Value>>
    : never;
};
