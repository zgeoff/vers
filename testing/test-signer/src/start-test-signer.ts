import { implement } from '@orpc/server';
import { servicesContract } from '@vers/accounts-contract';
import { openLink, signPlayerToken } from '@vers/caller';
import type { Clock, Unknown } from '@vers/caller';
import { stringifyCanonical } from '@vers/canonical-json';
import type { Json } from '@vers/canonical-json';
import type { AvatarID, Consent } from '@vers/ledger-contract';
import type { CallsToGame } from '@vers/play/contract';
import type { Boot } from '@vers/service-http';
import { createServiceRoutes, startListener } from '@vers/service-http';
import { exportSPKI, generateKeyPair } from 'jose';

interface Options {
  listen?: Boot['listen'];
  clock: Clock;
  port: number;
  gameKeys: ReadonlyArray<string>;
  callsToGame?: Pick<CallsToGame, 'readAccountID'>;
}

interface TestSession {
  accountID: string;
  sessionID: string;
}

interface YesInput {
  readonly by: AvatarID;
  readonly feature: string;
  readonly key: string;
  readonly moves: Json;
}

type YesAnswer =
  | Unknown
  | { readonly kind: 'not-yours' | 'signed-out' }
  | { readonly kind: 'signed'; readonly consent: Consent };

export async function startTestSigner(options: Options) {
  const players = await generateKeyPair('Ed25519');
  const yeses = await generateKeyPair('Ed25519');

  const publicKeys = {
    players: [await exportSPKI(players.publicKey)],
    yeses: [await exportSPKI(yeses.publicKey)],
  };

  const sessions = new Map<string, string>();

  const endSession = (sessionID: string) => {
    sessions.delete(sessionID);
  };

  const startSession = (accountID: string = crypto.randomUUID()) => {
    for (const [id, owner] of sessions) {
      if (owner === accountID) {
        endSession(id);
      }
    }

    const sessionID = crypto.randomUUID();

    sessions.set(sessionID, accountID);

    return { accountID, sessionID };
  };

  const createToken = (session: TestSession) => {
    if (sessions.get(session.sessionID) !== session.accountID) {
      throw new Error('Session ended');
    }

    return signPlayerToken(
      { ...session, nowMs: options.clock.now() },
      { id: 'player', privateKey: players.privateKey },
    );
  };

  const signYes = async (session: TestSession, input: YesInput): Promise<YesAnswer> => {
    const accountID = session.accountID;
    const sessionID = session.sessionID;

    if (sessions.get(sessionID) !== accountID) {
      return { kind: 'signed-out' };
    }

    const by = input.by;
    const untilMs = options.clock.now() + 300_000;

    const text = stringifyCanonical({
      by,
      feature: input.feature,
      key: input.key,
      moves: input.moves,
      untilMs,
    });

    const owner = await options.callsToGame?.readAccountID(by);

    if (!owner || owner.kind === 'unknown') {
      return { kind: 'unknown' };
    }

    if (owner.kind !== 'found' || owner.accountID !== accountID) {
      return { kind: 'not-yours' };
    }

    if (sessions.get(sessionID) !== accountID) {
      return { kind: 'signed-out' };
    }

    const bytes = new TextEncoder().encode(text);

    const signed = await crypto.subtle.sign('Ed25519', yeses.privateKey, bytes);

    const signature = Buffer.from(signed).toString('base64url');

    return { kind: 'signed', consent: { by, untilMs, signature } };
  };

  const router = {
    readSession: implement(servicesContract).readSession.handler((call) => {
      const session = call.input;
      const isLive = sessions.get(session.sessionID) === session.accountID;

      return { kind: isLive ? ('live' as const) : ('ended' as const) };
    }),
  };

  const running = await startListener(
    {
      hostname: '127.0.0.1',
      clock: options.clock,
      ...(options.listen ? { listen: options.listen, startWatchdog: () => () => {} } : {}),
      settings: {
        service: 'accounts',
        port: options.port,
        release: 'test',
        root: new Uint8Array(),
        file: ':memory:',
        threads: 1,
        fightsAtOnce: 1,
        urls: {},
        publicKeys: {
          ...publicKeys,
          services: {
            game: options.gameKeys,
            features: [],
            accounts: [],
            operator: [],
            publisher: [],
            release: [],
          },
        },
      },
    },
    (link) => openLink(link, createServiceRoutes(router, { readSession: ['game'] })),
  );

  let stopped: Promise<void> | undefined;

  const stop = () => {
    stopped ??= running.stop();

    return stopped;
  };

  return {
    startSession,
    endSession,
    createToken,
    signYes,
    publicKeys,
    stop,
    url: running.url.origin,
  };
}
