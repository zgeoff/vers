import { signServiceToken, unbuilt } from '@vers/caller';
import type { KeyAnswer, Unknown } from '@vers/caller';
import { buildTraceparent, createTraceContext } from '@vers/trace';
import { z } from 'zod';
import {
  createAvatarClient,
  createCompletionReader,
  createLedgerClient,
} from './calls/create-ledger-client';
import { buildFightArgs, readProof } from './calls/handle-fight';
import { readChainsReply } from './calls/handle-replay';
import { requestTrace } from './calls/request-trace';
import type { Boot } from './types';

type Peer = 'game' | 'keys' | 'accounts' | 'replay';

export async function createServiceRequest(
  boot: Boot,
  to: Peer,
  call: string,
  args: ReadonlyArray<unknown>,
) {
  const settings = boot.settings;
  const from = settings.service;
  const origin = settings.urls[`${to.toUpperCase()}_URL`];

  if (
    from === 'keys' ||
    from === 'replay' ||
    settings.signingKey === undefined ||
    origin === undefined
  ) {
    throw new Error('Missing peer settings');
  }

  const token = await signServiceToken({
    from,
    to,
    privateKey: settings.signingKey,
    nowMs: boot.clock.now(),
  });

  const timeout = { game: 5000, keys: 2000, accounts: 5000, replay: 35_000 };
  const trace = createTraceContext(requestTrace.getStore());

  return new Request(new URL(`/services/${call}`, origin).href, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${token}`,
      'content-type': 'application/json',
      traceparent: buildTraceparent(trace),
    },
    body: JSON.stringify(args),
    redirect: 'error',
    ...(boot.send ? {} : { signal: AbortSignal.timeout(timeout[to]) }),
  });
}

const keyReply = z.union([
  z.strictObject({ kind: z.literal('unknown') }),
  z.strictObject({ kind: z.literal('key'), key: z.string().regex(/^[0-9a-f]{64}$/u) }),
]);

interface KeyCalls {
  readStageKey: (avatarID: string, closingEntryID: string) => Promise<KeyAnswer>;
  readCraftKey: (avatarID: string, burntItemID: string) => Promise<KeyAnswer>;
  readNodeKey: (avatarID: string, nodeID: string) => Promise<KeyAnswer>;
}

const reportFigure = z.strictObject({
  name: z.enum(['fight/kills', 'play/xp']),
  amount: z.int().nonnegative(),
  subject: z.string(),
});

const playReport = z.strictObject({
  stream: z.literal('play'),
  number: z.int().positive(),
  avatarID: z.string().min(1),
  playedAtMs: z.int().nonnegative(),
  worn: z.tuple([]),
  figures: z.array(reportFigure).min(1).max(200),
});

export const reportReply = z.strictObject({
  kind: z.literal('reports'),
  last: z.int().nonnegative(),
  reports: z.array(playReport).max(500),
});

export const accountReply = z.union([
  z.strictObject({ kind: z.literal('found'), accountID: z.string().min(1) }),
  z.strictObject({ kind: z.literal('not-found') }),
  z.strictObject({ kind: z.literal('unknown') }),
]);

export function createPeerCall(
  boot: Boot,
  to: 'game',
  call: 'readReports',
): (after: number, limit: number) => Promise<Unknown | z.infer<typeof reportReply>>;

export function createPeerCall<Stat extends string>(
  boot: Boot,
  to: 'game',
  call: 'openLedger',
  names: ReadonlyArray<Stat>,
): ReturnType<typeof createLedgerClient<Stat>>;

export function createPeerCall<Stat extends string>(
  boot: Boot,
  to: 'game',
  call: 'openAvatarLedger',
  names: ReadonlyArray<Stat>,
): ReturnType<typeof createAvatarClient<Stat>>;

export function createPeerCall(
  boot: Boot,
  to: 'game',
  call: 'readCompletion',
): ReturnType<typeof createCompletionReader>;

export function createPeerCall(
  boot: Boot,
  to: 'game',
  call: 'readAccountID',
): (avatarID: string) => Promise<z.infer<typeof accountReply>>;

export function createPeerCall<Call extends keyof KeyCalls>(
  boot: Boot,
  to: 'keys',
  call: Call,
): KeyCalls[Call];

export function createPeerCall(
  boot: Boot,
  to: 'accounts',
  call: 'readSession',
): (sessionID: string) => Promise<Unknown | { kind: 'live' | 'ended' }>;

export function createPeerCall<Name extends string>(
  boot: Boot,
  to: 'replay',
  call: 'play',
  statNames: ReadonlyArray<Name>,
): (...args: Array<unknown>) => Promise<ReturnType<typeof readProof<Name>>>;

export function createPeerCall(
  boot: Boot,
  to: 'replay',
  call: 'playChains',
): (...args: Array<unknown>) => Promise<ReturnType<typeof readChainsReply>>;

export function createPeerCall(
  boot: Boot,
  to: 'game',
  call: string,
): (...args: Array<unknown>) => Promise<Unknown>;

export function createPeerCall(boot: Boot, to: Peer, call: string, names?: ReadonlyArray<string>) {
  if (to === 'replay' && call === 'play' && names) {
    return async (...args: Array<unknown>) => {
      const body = await sendCall(boot, to, call, buildFightArgs(args));

      return readProof(body, names);
    };
  }

  if (to === 'replay' && call === 'playChains') {
    return async (...args: Array<unknown>) => {
      const body = await sendCall(boot, to, call, args);

      return readChainsReply(body);
    };
  }

  if (to === 'game') {
    const send = (args: ReadonlyArray<unknown>) => sendCall(boot, to, call, args);

    if (call === 'readReports') {
      return async (after: number, limit: number) => {
        const reply = await send([after, limit]);

        const parsed = reportReply.safeParse(reply);

        return parsed.success ? parsed.data : { kind: 'unknown' };
      };
    }

    if (call === 'openLedger' && names) {
      return createLedgerClient(send, names);
    }

    if (call === 'openAvatarLedger' && names) {
      return createAvatarClient(send, names);
    }

    if (call === 'readCompletion') {
      return createCompletionReader(send);
    }
  }

  if (to === 'game' && call === 'readAccountID') {
    return async (avatarID: string): Promise<z.infer<typeof accountReply>> => {
      const body = await sendCall(boot, to, call, [avatarID]);

      const reply = accountReply.safeParse(body);

      return reply.success ? reply.data : { kind: 'unknown' };
    };
  }

  if (to === 'keys') {
    return async (avatarID: string, subject: string): Promise<KeyAnswer> => {
      const body = await sendCall(boot, to, call, [avatarID, subject]);

      const reply = keyReply.parse(body);

      return reply.kind === 'unknown'
        ? reply
        : { kind: 'key', key: Uint8Array.from(Buffer.from(reply.key, 'hex')) };
    };
  }

  if (to === 'accounts') {
    return async (sessionID: string): Promise<Unknown | { kind: 'live' | 'ended' }> => {
      const body = await sendCall(boot, to, call, [sessionID]);

      const reply = sessionReply.safeParse(body);

      return reply.success ? reply.data : { kind: 'unknown' };
    };
  }

  return unbuilt;
}

const sessionReply = z.union([
  z.strictObject({ kind: z.literal('unknown') }),
  z.strictObject({ kind: z.enum(['live', 'ended']) }),
]);

async function sendCall(
  boot: Boot,
  to: Peer,
  call: string,
  args: ReadonlyArray<unknown>,
): Promise<unknown> {
  const request = await createServiceRequest(boot, to, call, args);

  let response: Response;

  try {
    response = boot.send ? await boot.send(request) : await fetch(request);
  } catch {
    return { kind: 'unknown' };
  }

  if (!response.ok) {
    await response.body?.cancel();

    if (response.status >= 500) {
      return { kind: 'unknown' };
    }

    throw new Error(`${to} refused ${call} (${response.status})`);
  }

  try {
    return await response.json();
  } catch {
    return { kind: 'unknown' };
  }
}
