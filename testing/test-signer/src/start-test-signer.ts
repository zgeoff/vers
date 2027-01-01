import { implement } from '@orpc/server';
import { servicesContract } from '@vers/accounts-contract';
import { openLink, signPlayerToken } from '@vers/caller';
import type { Clock, TokenUse } from '@vers/caller';
import type { Json } from '@vers/canonical-json';
import { YES_LASTS_MS, writeYes } from '@vers/ledger-contract';
import type { AvatarID, Consent } from '@vers/ledger-contract';
import { signText } from '@vers/ledger-contract/sign-text';
import type { Boot } from '@vers/service-http';
import { createServiceRoutes, startListener } from '@vers/service-http';
import { exportSPKI, generateKeyPair } from 'jose';

interface Options {
  listen?: Boot['listen'];
  clock: Clock;
  port: number;
  gameKeys: ReadonlyArray<string>;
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
  | { readonly kind: 'signed-out' }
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

  // an account whose ID starts with qa- is a QA one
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

  const createToken = (session: TestSession, use: TokenUse) => {
    if (sessions.get(session.sessionID) !== session.accountID) {
      throw new Error('Session ended');
    }

    return signPlayerToken(
      { ...session, use, nowMs: options.clock.now() },
      { id: 'player', privateKey: players.privateKey },
    );
  };

  const signYes = async (session: TestSession, input: YesInput): Promise<YesAnswer> => {
    const accountID = session.accountID;

    if (sessions.get(session.sessionID) !== accountID) {
      return { kind: 'signed-out' };
    }

    const by = input.by;
    const untilMs = options.clock.now() + YES_LASTS_MS;
    const feature = input.feature;
    const text = writeYes({ accountID, by, feature, key: input.key, moves: input.moves, untilMs });

    const signature = await signText(text, yeses.privateKey);

    return { kind: 'signed', consent: { by, untilMs, signature } };
  };

  const router = {
    readSession: implement(servicesContract).readSession.handler((call) => {
      const session = call.input;
      const isLive = sessions.get(session.sessionID) === session.accountID;

      return isLive
        ? { kind: 'live' as const, isQA: session.accountID.startsWith('qa-') }
        : { kind: 'ended' as const };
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
            operator: [],
            web: [],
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
