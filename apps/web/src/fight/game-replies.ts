import { z } from 'zod';

const id = z.string();
const optionalID = id.nullable();
const number = z.int();
const time = number.nullable();
const way = z.enum(['self-found', 'trade']);

const version = z.object({
  number,
  fileHash: id,
  contentVersion: id,
  lowestAppNumber: number,
  goodForMs: number,
});

const news = z.object({
  settledID: optionalID,
  versions: z.array(version),
  timeLeftMs: time,
  marks: z.array(z.object({ name: id, grantID: id })),
  isHeld: z.boolean(),
  askAgainMs: time,
});

const avatar = z.object({
  avatarID: id,
  name: id,
  way,
  xp: number,
  level: number,
  createdAtMs: number,
});

const storedIDs = z.array(id);
const step = z.object({ id, openEntryID: id, previousID: id, atMs: number, result: id });

const plan = z.object({
  number,
  repeats: z.object({ kind: z.literal('start'), activityID: id, nodeID: id }).nullable(),
  afterDefeat: z.enum(['retry', 'stop']),
});

const opened = z.object({
  kind: z.literal('opened'),
  name: id,
  way,
  mapSeed: number,
  historyID: id,
  historyAfterID: optionalID,
  lastStoredID: optionalID,
  tipEntryID: optionalID,
  core: z.json(),
  openStage: z.object({ entryID: id, version, steps: z.array(step) }).nullable(),
  storedIDs,
  plan: plan.nullable(),
  sinceLastLinkMs: time,
  news,
});

const outcome = z.discriminatedUnion('kind', [
  z.object({ kind: z.enum(['landed', 'resend', 'history-unknown']) }),
  z.object({
    kind: z.literal('wait'),
    reason: z.enum([
      'not-enough-time',
      'server-catching-up',
      'too-much-unpaid',
      'version-not-known-yet',
    ]),
    retryAfterMs: number,
  }),
  z.object({
    kind: z.literal('never'),
    fromID: id,
    reason: z.enum([
      'fact-lost',
      'malformed',
      'stage-too-long',
      'version-expired',
      'version-went-back',
    ]),
  }),
  z.object({
    kind: z.literal('history-ended'),
    historyID: id,
    reason: z.enum(['avatar-deleted', 'reset', 'signed-out', 'taken-over']),
  }),
]);

const stat = z.enum(['bleeding/chance', 'bleeding/damage', 'fight/damage', 'fight/life']);
const line = z.object({ stat, amount: number });
const lines = z.array(line);

const item = z.object({
  id,
  base: id,
  baseLines: lines,
  class: id,
  affixes: z.array(z.object({ affix: id, roll: number, line })),
  madeFrom: z.array(id),
});

const owner = z.union([
  z.object({ kind: z.literal('avatar'), avatarID: id }),
  z.object({ kind: z.literal('purse'), economy: id, id }),
]);

const gear = z.discriminatedUnion('kind', [
  z.object({ kind: z.literal('free'), item }),
  z.object({ kind: z.literal('held'), item, feature: id, holdID: id, lentTo: optionalID }),
  z.object({
    kind: z.literal('borrowed'),
    item,
    lentBy: z.object({ feature: id, holdID: id, owner }),
  }),
]);

const count = z.object({ name: id, amount: number });
const balance = count.extend({ grantID: id });
const reward = z.object({ entryID: id, xp: number, items: z.array(item), counts: z.array(count) });
const entry = z.object({ archetypeID: id, weight: number.min(1).max(2 ** 32) });
const pool = z.object({ id, entries: z.tuple([entry], entry) });
const drop = z.object({ name: id, chance: number.min(1).max(1_000_000), needs: optionalID });
const amount = 1_000_000_000_000;

const skills = z
  .array(
    z.strictObject({
      id: id.regex(/^[A-Za-z0-9_-]+$/u).refine((value) => value !== 'none'),
      damageMilli: number.min(0).max(amount),
      attackMs: number.min(25).max(7_200_000),
    }),
  )
  .min(1)
  .max(20);

const archetypes = z.array(
  z.object({
    id,
    name: id,
    baseLevel: number.positive(),
    baseLife: number.positive().max(amount),
    baseXP: number.nonnegative(),
    lines,
    skills,
  }),
);

const bases = z.array(
  z.object({ name: id, title: id, class: id, slots: number.min(0).max(10), lines }),
);

const affixes = z.array(
  z.object({
    name: id,
    fits: z.array(id),
    line: z.object({ stat, least: number, most: number }),
  }),
);

const change = z.object({ kind: z.literal('add'), affixes: z.array(id) });

const crafts = z.array(
  z.object({
    name: id,
    title: id,
    fits: z.array(id),
    change,
  }),
);

const itemDrop = drop.extend({ kind: z.literal('item') });
const countDrop = drop.extend({ kind: z.literal('count'), least: number, most: number });
const gives = z.array(z.union([itemDrop, countDrop]));
const counted = z.array(z.object({ name: id, title: id, trades: z.boolean(), most: number }));
const key = z.object({ kind: z.literal('node'), id });
const records = z.array(z.object({ key, value: z.json() }));
const kept = z.array(z.object({ avatarID: id, lastEntryID: optionalID }));
const waveCount = number.min(1).max(999);
const waveSize = number.min(1).max(2 ** 32 - 1);
const positive = number.positive();
const duration = positive.max(7_200_000);
const cost = number.nonnegative();

const content = z.object({
  contentVersion: id,
  encounter: z.object({
    contentVersion: id,
    archetypes,
    pools: z.tuple([pool], pool),
    tuning: z.object({
      waveCountMin: waveCount,
      waveCountMax: waveCount,
      waveSizeMin: waveSize,
      waveSizeMax: waveSize,
      difficultyScalingFactor: positive,
    }),
  }),
  activities: z.array(
    z.object({
      id,
      startCostMs: cost,
      maximumMs: duration,
    }),
  ),
  items: z.object({
    bases,
    affixes,
    crafts,
  }),
  counted,
  drops: z.array(
    z.object({
      enemy: id,
      gives,
    }),
  ),
});

export const gameReplies = {
  createSignInNumber: z.object({ signInNumber: number }),
  takeDevice: z.union([
    z.object({ kind: z.literal('taken'), timeLeftMs: time, restoredToMs: time }),
    z.object({ kind: z.literal('later-sign-in-won') }),
  ]),
  openAvatar: z.union([opened, z.object({ kind: z.literal('not-your-device'), storedIDs })]),
  readRecords: z.union([
    z.object({
      kind: z.literal('page'),
      records,
      nextID: optionalID,
    }),
    z.object({ kind: z.literal('moved') }),
  ]),
  revealNodes: z.array(
    z.object({ kind: z.literal('revealed-node'), id, seed: id, contentsRoll: number }),
  ),
  readContent: content,
  readRulesFile: z.object({ source: id }),
  readRewards: z.union([
    z.object({ kind: z.literal('page'), rewards: z.array(reward), nextCursor: optionalID }),
    z.object({ kind: z.literal('restart') }),
  ]),
  readGoods: z.object({
    account: z.object({
      economy: id,
      changeNumber: number,
      counts: z.array(balance),
    }),
    gear: z.array(gear),
  }),
  createAvatar: z.union([
    z.object({ kind: z.literal('created'), avatar }),
    z.object({ kind: z.literal('name-taken') }),
    z.object({ kind: z.literal('too-many'), most: z.literal(5) }),
  ]),
  listAvatars: z.array(avatar),
  renameAvatar: z.object({ kind: z.enum(['renamed', 'name-taken']) }),
  deleteAvatar: z.object({ kind: z.enum(['deleted', 'name-differs']) }),
  leaveDevice: z.union([
    z.object({
      kind: z.enum(['left', 'not-your-device']),
      kept,
    }),
    z.object({ kind: z.enum(['later-sign-in-won', 'links-missing']) }),
  ]),
  deliver: z.object({ lastStoredID: optionalID, planNumber: number, news, outcome }),
};
