import { getLogger } from '@logtape/logtape';
import { NoReplyError } from '@vers/caller';
import { recordFeatureCall } from './record-feature-call';
import type { FeatureCalls, FeaturesParts } from './types';

export function createFeatureRouter(
  parts: Omit<FeaturesParts, 'link' | 'reportError'>,
  register?: (
    instance: ReturnType<FeaturesParts['features'][number]['create']>,
    id: string,
  ) => void,
): FeatureCalls {
  const clock = parts.clock;
  const game = parts.game;

  const features = new Map(
    parts.features.map(
      (feature) =>
        [
          feature.id,
          feature.create(
            {
              ledger: game.openLedger(feature.id),
              clock,
              readItemContent: game.readItemContent,
              readAvatarID: game.readAvatarID,
            },
            parts.file,
          ),
        ] as const,
    ),
  );

  if (register) {
    for (const [id, instance] of features) {
      register(instance, id);
    }
  }

  const owners = new Map<string, string>();

  return {
    call: async (player, request) => {
      const sent = { ...request };
      const feature = features.get(sent.feature);

      if (!feature || !feature.names.includes(sent.name)) {
        return { kind: 'no-such-call' };
      }

      const start = clock.now();
      let kind = 'failed';

      try {
        if (!owners.has(sent.avatarID)) {
          const owner = await game.readAccountID(sent.avatarID);

          if (owner.kind === 'unknown') {
            kind = owner.kind;

            return owner;
          }

          if (owner.kind === 'found') {
            owners.set(sent.avatarID, owner.accountID);
          }
        }

        if (owners.get(sent.avatarID) !== player.accountID) {
          kind = 'no-such-avatar';

          return { kind: 'no-such-avatar' };
        }

        const id = sent.avatarID;
        const name = sent.feature;
        const goods = game.openAvatarLedger(id);

        const answer = await feature.serve(player, sent, goods, async (key) => {
          try {
            return await game.readCompletion(name, id, key);
          } catch (error) {
            getLogger(['vers', 'features']).error('Completion lookup failed', {
              feature: name,
              error,
            });

            return { kind: 'unknown' };
          }
        });

        kind = answer.kind;

        return answer;
      } catch (error) {
        if (error instanceof NoReplyError) {
          kind = 'unknown';

          return { kind: 'unknown' };
        }

        getLogger(['vers', 'features']).error('Feature call failed', {
          feature: sent.feature,
          call: sent.name,
          avatarID: sent.avatarID,
          error,
        });

        throw error;
      } finally {
        recordFeatureCall(sent.feature, sent.name, kind, clock.now() - start);
      }
    },
  };
}
