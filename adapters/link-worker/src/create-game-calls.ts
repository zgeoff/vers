import { NoReplyError } from '@vers/caller';
import type { SendPortCall } from './ports/types';
import type { GamePeer } from './types';

export function createGameCalls<Game>(
  peer: GamePeer,
  names: Readonly<Record<keyof Game, true>>,
): Game;

export function createGameCalls(peer: GamePeer, names: Readonly<Record<string, true>>) {
  const calls = new Map(Object.entries(buildCalls(peer.send)));

  return Object.fromEntries(
    Object.keys(names).map((name) => {
      const call = calls.get(name);

      if (!call) {
        throw new RangeError(`Unknown game call ${name}`);
      }

      return [name, call];
    }),
  );
}

function buildCalls(send: SendPortCall) {
  return {
    openLedger: (feature: string) => ({
      submit: (batch: unknown) => sendWrite(send, 'openLedger', [feature, 'submit', batch]),
      readHold: (holdID: string) => sendRead(send, 'openLedger', [feature, 'readHold', holdID]),
      listHolds: (afterID: string | null) =>
        sendRead(send, 'openLedger', [feature, 'listHolds', afterID]),
      readItems: (itemIDs: ReadonlyArray<string>) =>
        sendRead(send, 'openLedger', [feature, 'readItems', itemIDs]),
    }),
    openAvatarLedger: (avatarID: string) => ({
      readAccount: () => sendRead(send, 'openAvatarLedger', [avatarID, 'readAccount']),
      listGear: (afterID: string | null) =>
        sendRead(send, 'openAvatarLedger', [avatarID, 'listGear', afterID]),
    }),
    readCompletion: (feature: string, avatarID: string, key: string) =>
      sendWrite(send, 'readCompletion', [feature, avatarID, key]),
    readItemContent: () => sendRead(send, 'readItemContent', []),
    readReports: (after: number, limit: number) => sendWrite(send, 'readReports', [after, limit]),
    readAccountID: (avatarID: string) => sendWrite(send, 'readAccountID', [avatarID]),
    readAvatarID: (name: string) => sendWrite(send, 'readAvatarID', [name]),
  };
}

async function sendWrite(send: SendPortCall, name: string, args: ReadonlyArray<unknown>) {
  const reply = await sendCall(send, name, args);

  return reply.kind === 'unknown' ? reply : reply.answer;
}

async function sendCall(send: SendPortCall, name: string, args: ReadonlyArray<unknown>) {
  const reply = await send(name, args);

  if (reply.kind === 'answered') {
    return reply;
  }

  if (reply.kind === 'failed' && reply.why === 'refused') {
    throw new Error(`game refused ${name}`);
  }

  return { kind: 'unknown' as const };
}

async function sendRead(send: SendPortCall, name: string, args: ReadonlyArray<unknown>) {
  const reply = await sendCall(send, name, args);

  if (reply.kind === 'unknown') {
    throw new NoReplyError('Ledger read unavailable');
  }

  return reply.answer;
}
