import { z } from 'zod';

const hash = z.string().regex(/^[a-f0-9]{64}$/u);
const id = z.string().min(1);
const time = z.int().min(0).max(7_200_000);
const json = z.json();
const records = z.array(z.strictObject({ key: json, value: json }));

const state = z.strictObject({
  entryID: hash.nullable(),
  avatarID: id,
  mapSeed: z.int(),
  core: json,
  records,
  xp: z.int().nonnegative(),
  level: z.int().positive(),
});

const step = z.strictObject({
  id: hash,
  openEntryID: hash,
  previousID: hash,
  result: hash,
  atMs: time,
});

const node = z.strictObject({
  kind: z.literal('revealed-node'),
  id,
  contentsRoll: z.int(),
  seed: z.string().regex(/^[a-f0-9]{32}$/u),
});

const reference = z.strictObject({ id, hash });
const stated = z.strictObject({ core: json, pay: json, puts: records });

const entry = z.strictObject({
  id: hash,
  avatarID: id,
  historyID: id,
  previousID: id,
  version: z.int().nonnegative(),
  kind: id,
  role: z.enum(['opens', 'closes', 'other']),
  body: json,
  facts: z.array(reference),
  playedMs: time,
  result: hash,
  stated,
  deviceAtMs: z.int(),
  nodes: z.array(node),
  steps: z.array(step).max(1000),
  content: z.record(z.string(), json),
});

const duration = z.int().nonnegative();

const deliveryLink = z.discriminatedUnion('kind', [
  z.strictObject({
    kind: z.literal('entry'),
    entry: entry.omit({ nodes: true, steps: true, content: true }).extend({ playedMs: duration }),
  }),
  z.strictObject({ kind: z.literal('step'), step: step.extend({ atMs: duration }) }),
]);

const repeatPlan = z.strictObject({ kind: z.literal('start'), activityID: id, nodeID: id });

export const delivery = z
  .strictObject({
    avatarID: id,
    deviceID: id,
    historyID: id,
    afterID: id.nullable(),
    links: z.array(deliveryLink).max(500),
    plan: z
      .strictObject({
        number: z.int().nonnegative(),
        afterDefeat: z.enum(['retry', 'stop']),
        repeats: repeatPlan.nullable(),
      })
      .nullable(),
  })
  .refine((value) => new TextEncoder().encode(JSON.stringify(value)).length <= 262_144);

const fight = z.strictObject({
  settled: state,
  entry,
  stageKey: hash.nullable(),
  rulesFile: z.strictObject({ source: z.string(), hash }),
});

const args = z.tuple([fight]);
const outgoing = z.looseObject({ stageKey: z.instanceof(Uint8Array).nullable() });

export function buildFightArgs(values: ReadonlyArray<unknown>) {
  const [input] = z.tuple([outgoing]).parse(values);
  const stageKey = input.stageKey === null ? null : Buffer.from(input.stageKey).toString('hex');

  return [{ ...input, stageKey }];
}

export function readProof<Name extends string>(body: unknown, statNames: ReadonlyArray<Name>) {
  const proof = createProofSchema(statNames);
  const result = proof.safeParse(body);

  return result.success ? result.data : ({ kind: 'unknown' } as const);
}

export async function handleFight(calls: unknown, request: Request, names: ReadonlyArray<string>) {
  const handlers = createHandlers(names);

  const body: unknown = await request.json().catch(() => null);

  const parsed = args.safeParse(body);

  if (!parsed.success) {
    return new Response(null, { status: 400 });
  }

  const [input] = parsed.data;

  const stageKey =
    input.stageKey === null ? null : Uint8Array.from(Buffer.from(input.stageKey, 'hex'));

  const answer = await handlers.parse(calls).play({ ...input, stageKey });

  return Response.json(answer);
}

function createHandlers(names: ReadonlyArray<string>) {
  const proof = createProofSchema(names);
  const play = z.function({ input: [z.unknown()], output: z.promise(proof) });

  return z.object({ play });
}

function createProofSchema<Name extends string>(statNames: ReadonlyArray<Name>) {
  const line = z.strictObject({
    stat: z.enum(statNames),
    amount: z.int(),
  });

  const affix = z.strictObject({ affix: id, roll: z.int(), line });

  const item = z.strictObject({
    id,
    base: id,
    class: id,
    baseLines: z.array(line),
    affixes: z.array(affix),
    madeFrom: z.array(id),
  });

  const needs = z.strictObject({ name: id, grantID: id }).nullable();
  const count = z.strictObject({ name: id, amount: z.int().positive() });

  const drop = z.union([
    z.strictObject({ kind: z.literal('item'), item, needs }),
    z.strictObject({ kind: z.literal('count'), count, needs }),
  ]);

  const figure = z.strictObject({
    name: z.literal('fight/kills'),
    subject: z.string(),
    amount: z.int().nonnegative(),
  });

  const difference = z.strictObject({ path: id, proved: json, sent: json });

  const proved = z.strictObject({
    kind: z.literal('proved'),
    state,
    figures: z.array(figure),
    drops: z.array(drop),
  });

  const differs = z.strictObject({
    kind: z.literal('differs'),
    differences: z.array(difference).min(1),
  });

  const stopped = z.strictObject({
    kind: z.literal('stopped'),
    reason: z.enum(['deadline', 'crashed', 'file-broken']),
  });

  const sentFigure = figure.extend({
    name: z.enum(['fight/kills', 'play/xp']),
    amount: z.number(),
  });

  const invalid = proved
    .extend({
      figures: z.array(sentFigure),
    })
    .transform((value) => ({
      kind: 'differs' as const,
      differences: [{ path: 'figures', proved: value.figures, sent: null }],
    }));

  return z.union([
    proved,
    invalid,
    differs,
    stopped,
    z.strictObject({ kind: z.enum(['busy', 'unknown']) }),
  ]);
}
