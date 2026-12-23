import { ORPCError } from '@orpc/client';
import type { ActivityContract } from '@vers/contract-activity';
import { buildRPCTestClient } from '@vers/test-utils';
import { match } from 'ts-pattern';
import type { Meddling, MeddlingAnswer } from '../types';
import { SCOPE_TYPE } from './constants';

interface MeddlerOptions {
  // the meddler's own avatar
  readonly avatarID: string;
  readonly sendToServer: (request: Request) => Promise<Response>;
  readonly token: string;
}

interface Victim {
  readonly avatarID: string;
  readonly fightID: string;
}

export interface Meddler {
  readonly meddle: (meddling: Meddling, victim: Victim) => Promise<MeddlingAnswer>;
}

// Another player, signed in to their own account, whose device asks for someone else's fight.
export function createMeddler(options: MeddlerOptions): Meddler {
  const client = buildRPCTestClient<ActivityContract>(
    { handle: options.sendToServer },
    { token: options.token },
  );

  const sendMeddling = (meddling: Meddling, victim: Victim): Promise<unknown> =>
    match(meddling)
      .with('add-play', () =>
        client.trackActivityProgress({
          activityID: victim.fightID,
          checkpoints: [
            {
              hash: 'made-up',
              payload: {
                chainIndex: 1,
                entropySource: 'server-key',
                nextSeed: '1'.repeat(32),
                seed: '0'.repeat(32),
                time: 1000,
                type: 'started',
              },
              prevHash: 'made-up',
              version: 1,
            },
          ],
          expectedHead: 0,
        }),
      )
      .with('read-progress', () => client.getLatestActivityProgress({ avatarID: victim.avatarID }))
      .with('reuse-fight', () =>
        client.advanceActivity({
          activityID: victim.fightID,
          activityStart: {
            avatarID: options.avatarID,
            buildSnapshot: { level: 1, xp: 0 },
            contentVersion: '1',
            playedAt: null,
            predecessorActivityID: null,
            scopeID: '0_0',
            scopeType: SCOPE_TYPE,
            seed: '0'.repeat(32),
            simVersion: 'made-up',
            startChainIndex: 0,
            startHash: 'made-up',
            startKey: 'made-up',
          },
          continuations: [],
          expectedHead: 0,
        }),
      )
      .with('stop-fight', () =>
        client.stopActivity({ activityID: victim.fightID, avatarID: victim.avatarID }),
      )
      .exhaustive();

  return {
    meddle: async (meddling, victim) => {
      try {
        await sendMeddling(meddling, victim);

        return 'answered';
      } catch (error) {
        return error instanceof ORPCError && error.code === 'NOT_FOUND'
          ? 'no-such-fight'
          : 'refused';
      }
    },
  };
}
