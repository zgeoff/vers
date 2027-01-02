import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { NoReplyError } from '@vers/caller';
import { createServiceLink, readAnswer } from '@vers/caller/service-client';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import { buildItemContentSchema, contract } from '@vers/game-contract';
import { batchSchema, buildGearRowSchema, buildItemSchema } from '@vers/ledger-contract';
import type { GearRowOf } from '@vers/ledger-contract';
import type { CallsToGame } from '@vers/play/contract';
import { z } from 'zod';

const peer = { to: 'game', timeoutMs: 5000 } as const;

type AvatarLedger = ReturnType<CallsToGame['openAvatarLedger']>;

type GearRow = Awaited<ReturnType<AvatarLedger['listGear']>>[number];

type StatName = GearRow extends GearRowOf<infer Stat> ? Stat : never;

export function createGameClient(
  options: ServiceClientOptions,
  statNames: ReadonlyArray<StatName>,
): CallsToGame {
  const link = createServiceLink(contract.services, peer, options);
  const client: RouterContractClient<typeof contract.services> = createORPCClient(link);
  const items = z.array(buildItemSchema(z.enum(statNames)));
  const itemContent = buildItemContentSchema(z.enum(statNames));
  const gear = z.array(buildGearRowSchema(z.enum(statNames)));

  return {
    openLedger: (feature) => ({
      submit: (batch) => {
        const sent = batchSchema.safeParse(batch);

        return sent.success
          ? readAnswer(client.submit({ feature, batch: sent.data }))
          : Promise.resolve({ kind: 'refused', why: 'malformed' });
      },
      readHold: (holdID) => client.readHold({ feature, holdID }),
      listHolds: (afterID) => client.listHolds({ feature, afterID }),
      readItems: async (itemIDs) => {
        const rows = await client.readItems({ feature, itemIDs });

        return readStats(items, rows);
      },
    }),
    openAvatarLedger: (avatarID) => ({
      readAccount: () => client.readAccount({ avatarID }),
      listGear: async (afterID) => {
        const rows = await client.listGear({ avatarID, afterID });

        return readStats(gear, rows);
      },
    }),
    readCompletion: (feature, avatarID, key) =>
      readAnswer(client.readCompletion({ feature, avatarID, key })),
    readItemContent: async () => {
      const content = await client.readItemContent();

      return readStats(itemContent, content);
    },
    readReports: (after, limit) => readAnswer(client.readReports({ after, limit })),
    readAccountID: (avatarID) => readAnswer(client.readAccountID({ avatarID })),
    readAvatarID: (name) => readAnswer(client.readAvatarID({ name })),
  };
}

// the contract takes any short name as a stat, because its lib doesn't know the game's list
function readStats<Row>(schema: z.ZodType<Row>, rows: unknown) {
  const parsed = schema.safeParse(rows);

  if (!parsed.success) {
    throw new NoReplyError('The game sent an unknown stat', { cause: parsed.error });
  }

  return parsed.data;
}
