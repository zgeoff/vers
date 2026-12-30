import { createORPCClient } from '@orpc/client';
import type { RouterContractClient } from '@orpc/contract';
import { createServiceLink, readAnswer } from '@vers/caller/service-client';
import type { ServiceClientOptions } from '@vers/caller/service-client';
import type { Proof, Replay } from '@vers/play/contract';
import { buildDropsSchema, contract } from '@vers/replay-contract';
import type { SentProof } from '@vers/replay-contract';
import type { Figure } from '@vers/report';
import { z } from 'zod';

// two runs of 15 seconds each, and time for the answer to come back
const peer = { to: 'replay', timeoutMs: 35_000 } as const;

type Drop = Extract<Proof, { kind: 'proved' }>['drops'][number];

type StatName = Extract<Drop, { kind: 'item' }>['item']['baseLines'][number]['stat'];

export function createReplayClient(
  options: ServiceClientOptions,
  statNames: ReadonlyArray<StatName>,
): Replay {
  const link = createServiceLink(contract, peer, options);
  const client: RouterContractClient<typeof contract> = createORPCClient(link);
  const dropsSchema = buildDropsSchema(z.enum(statNames));

  return {
    play: async (fight) => {
      const stageKey = fight.stageKey && Buffer.from(fight.stageKey).toString('hex');

      const proof = await readAnswer(client.play({ ...fight, stageKey }));

      return proof.kind === 'proved' ? readProved(proof, dropsSchema) : proof;
    },
    playChains: (rulesFile, chains) => readAnswer(client.playChains({ rulesFile, chains })),
  };
}

type Proved = Extract<SentProof, { kind: 'proved' }>;

function readProved(proof: Proved, dropsSchema: z.ZodType<ReadonlyArray<Drop>>): Proof {
  const drops = dropsSchema.safeParse(proof.drops);

  if (!drops.success) {
    return { kind: 'unknown' };
  }

  const figures = proof.figures.filter((figure) => isFightFigure(figure));

  if (figures.length < proof.figures.length) {
    return {
      kind: 'differs',
      differences: [{ path: 'figures', proved: proof.figures, sent: null }],
    };
  }

  return { ...proof, figures, drops: drops.data };
}

function isFightFigure(figure: Proved['figures'][number]): figure is Figure {
  return figure.name === 'fight/kills' && Number.isSafeInteger(figure.amount) && figure.amount >= 0;
}
