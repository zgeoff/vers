import { MAX_ENTRY_BYTES } from '@vers/chain';
import { buildEncounterKinds, getEncounterKind } from '@vers/fight';
import { MAX_WORN } from '@vers/report';
import type { StatName } from '@vers/stats';
import { MAX_DIFFICULTY } from '@vers/worldmap';
import { z } from 'zod/mini';
import { buildProgress } from '../build-progress';
import { MAX_XP } from '../constants';
import { isSlotID } from '../is-slot-id';
import { buildEnemy } from '../map/build-enemy';
import type { ContentDocument } from '../types';

const amount = 1_000_000_000_000;

// the widest range that one roll can cover
const MAX_WEIGHT = 2 ** 32;

export function buildContentSchema(
  effectStats: ReadonlyArray<string>,
  solo: ReadonlyArray<string>,
  history: {
    readonly previous?: ReadonlyArray<ContentDocument>;
    readonly active?: ReadonlyArray<ContentDocument>;
    readonly faucets?: ReadonlyArray<string>;
  } = {},
) {
  // the ID of an item holds the name of its base, and the game takes IDs of 512 characters at most
  const name = z.string().check(z.regex(/^[A-Za-z0-9_/-]{1,100}$/u));
  const id = z.string().check(z.regex(/^[A-Za-z0-9_-]+$/u));

  // canonical JSON has no form for half of a character
  const title = z.string().check(z.regex(/^[^\uD800-\uDFFF]+$/u));
  const count = buildRange(1, amount);
  const line = { name, chance: buildRange(1, 1_000_000), needs: z.nullable(name) };

  const gives = z.discriminatedUnion('kind', [
    z.strictObject({ ...line, kind: z.literal('item') }),
    z.strictObject({
      ...line,
      kind: z.literal('count'),
      least: count,
      most: buildRange(1, 1_000_000),
    }),
  ]);

  const poolEntry = z.strictObject({ archetypeID: id, weight: buildRange(1, MAX_WEIGHT) });
  const pool = z.strictObject({ id, entries: z.tuple([poolEntry], poolEntry) });

  const skillShape = {
    id: id.check(z.refine((value) => value !== 'none')),
    leastMilli: buildRange(0, amount),
    mostMilli: buildRange(0, amount),
    attackMs: buildRange(25, 7_200_000),
  };

  const skill = z.strictObject(skillShape).check(z.refine(isDamageOrdered));
  const titledSkill = z.strictObject({ ...skillShape, title }).check(z.refine(isDamageOrdered));
  const fits = z.array(name).check(z.minLength(1), z.refine(isUnique));

  const stat = z.custom<StatName>(
    (value) =>
      typeof value === 'string' &&
      (value === 'fight/life' || value === 'fight/damage' || effectStats.includes(value)),
  );

  const titledStat = z.strictObject({ name: stat, title, unit: z.enum(['chance', 'points']) });

  const effectIDs = new Set(effectStats.map((value) => getOwner(value)));

  const effect = z.strictObject({
    id: id.check(z.refine((value) => effectIDs.has(value))),
    title,
    kind: z.enum(['buff', 'debuff']),
  });

  const lines = z.array(z.strictObject({ stat, amount: buildRange(-amount, amount) }));

  const enemy = z.strictObject({
    id,
    name: title,
    baseLevel: buildRange(1),
    baseLife: count,
    baseXP: buildRange(0),
    lines,
    skills: z.array(skill).check(z.minLength(1), z.maxLength(20)),
  });

  const encounter = z.strictObject({
    contentVersion: title,
    archetypes: z.array(enemy),
    pools: z.tuple([pool], pool),
    tuning: z.strictObject({ growthPercent: buildRange(0, amount) }),
  });

  const avatarLine = z.strictObject({
    stat,
    amount: buildRange(-amount, amount),
    perLevel: buildRange(-amount, amount),
  });

  const avatarLines = z.array(avatarLine).check(z.maxLength(10));

  // the opening entry holds the lines of each worn item twice
  const gearLines = lines.check(z.maxLength(10));

  const base = z.strictObject({
    name,
    title,
    class: name,
    slots: buildRange(0, 10),
    lines: gearLines,
  });

  const weight = buildRange(1, MAX_WEIGHT);
  const affixCount = buildRange(0, 10);
  const rarity = z.strictObject({ name, title, weight, least: affixCount, most: affixCount });
  const rarities = z.array(rarity).check(z.minLength(1));

  const affix = z.strictObject({
    name,
    title,
    group: name,
    weight,
    fits,
    line: z.strictObject({
      stat,
      least: buildRange(-amount, amount),
      most: buildRange(-amount, amount),
    }),
  });

  const names = z.array(name).check(z.minLength(1), z.refine(isUnique));

  const craft = z.strictObject({
    name,
    title,
    fits,
    price: z.array(z.strictObject({ name, amount: count })).check(z.minLength(1)),
    change: z.strictObject({ kind: z.literal('add'), affixes: names }),
  });

  const policy = z.union(buildEncounterKinds().map((kind) => kind.buildPolicy()));

  const activity = z.strictObject({
    id,
    title,
    startCostMs: buildRange(0),
    maximumMs: buildRange(1, 7_200_000),
    stages: z.tuple([policy], policy),
  });

  const thing = z.strictObject({ name, title, trades: z.boolean(), most: count });
  const drop = z.strictObject({ enemy: id, gives: z.array(gives) });

  const slot = z.strictObject({
    id: z.string().check(z.refine(isSlotID)),
    title,
    takes: fits,
    emptyLines: gearLines,
  });

  const slots = z.array(slot).check(z.maxLength(MAX_WORN));

  return z
    .strictObject({
      contentVersion: title,
      encounter,
      avatar: z.strictObject({ lines: avatarLines }),
      activities: z.array(activity),
      stats: z.array(titledStat),
      effects: z.array(effect),
      items: z.strictObject({
        rarities,
        bases: z.array(base),
        affixes: z.array(affix),
        crafts: z.array(craft),
      }),
      gear: z.strictObject({
        slots,
        skills: z.tuple([titledSkill], titledSkill),
      }),
      counted: z.array(thing),
      drops: z.array(drop),
    })
    .check(
      z.refine(
        (content: ContentDocument) =>
          isEncounterValid(content) &&
          areItemsValid(content, solo) &&
          isGearValid(content) &&
          areStatsTitled(content) &&
          areEffectsTitled(content) &&
          areDropsValid(content) &&
          matchesHistory(
            content,
            history.previous ?? [],
            history.active ?? [],
            history.faucets ?? [],
          ),
      ),
    );
}

function buildRange(low: number, high = Number.MAX_SAFE_INTEGER) {
  return z.int().check(z.minimum(low), z.maximum(high));
}

function isDamageOrdered(
  skill: Pick<ContentDocument['gear']['skills'][number], 'leastMilli' | 'mostMilli'>,
) {
  return skill.leastMilli <= skill.mostMilli;
}

function isUnique(values: ReadonlyArray<string>) {
  return new Set(values).size === values.length;
}

// the folder that a stat is named after, such as the effect that reads it
function getOwner(stat: string) {
  return stat.split('/')[0] ?? '';
}

// The opening entry of a stage also holds the avatar's build, its marks and its facts. Each slot adds
// an item of up to 20 lines, twice, with its ID and the hash of its fact.
const START_BYTES = 4 * 1024;
const SLOT_BYTES = 2 * 1024;

function isEncounterValid(content: ContentDocument) {
  const encounter = content.encounter;
  const activities = content.activities;
  const archetypes = encounter.archetypes;
  const pools = encounter.pools;
  const growthPercent = encounter.tuning.growthPercent;

  // the most that the hardest difficulty multiplies a number by, rounded up
  const max = Math.ceil((100 + (MAX_DIFFICULTY - 1) * growthPercent) / 100);

  const sizes = activities.flatMap((activity) =>
    activity.stages.map((policy) => ({
      ...getEncounterKind(policy.kind).measure(policy),
      maximumMs: activity.maximumMs,
    })),
  );

  const maxEnemyBytes = MAX_ENTRY_BYTES - START_BYTES - content.gear.slots.length * SLOT_BYTES;
  const mostEnemies = Math.max(0, ...sizes.map((size) => size.mostEnemies));

  return (
    sizes.every((size) => size.lastsMs === null || size.lastsMs <= size.maximumMs) &&
    isUnique(activities.map((activity) => activity.id)) &&
    isUnique(archetypes.map((enemy) => enemy.id)) &&
    isUnique(pools.map((pool) => pool.id)) &&
    archetypes.every(
      (enemy) =>
        enemy.baseLife * max * 1000 <= amount &&
        areTotalsValid(enemy.lines, enemy.baseLife * 1000) &&
        areTotalsValid(enemy.lines, enemy.baseLife * max * 1000) &&
        enemy.baseXP * max * mostEnemies <= Number.MAX_SAFE_INTEGER - MAX_XP &&
        enemy.skills.every((skill) => skill.mostMilli * max <= amount),
    ) &&
    pools.every(
      (pool) =>
        isWeightValid(pool.entries) &&
        pool.entries.every((entry) => {
          const enemy = archetypes.find((candidate) => candidate.id === entry.archetypeID);

          if (!enemy) {
            return false;
          }

          // A pool can fill every slot with its largest enemy. Count brackets and commas
          // without allocating the enemies. buildEntry checks the complete envelope.
          const largest = buildEnemy(enemy, MAX_DIFFICULTY, growthPercent);

          const bytes = new TextEncoder().encode(JSON.stringify(largest)).length;

          return sizes.every(
            (size) => 1 + size.mostGroups * 2 + size.mostEnemies * (bytes + 1) <= maxEnemyBytes,
          );
        }),
    )
  );
}

function areTotalsValid(
  lines: ContentDocument['encounter']['archetypes'][number]['lines'],
  life: number,
) {
  const sums = new Map<string, number>([['fight/life', life]]);

  for (const line of lines) {
    const sum = (sums.get(line.stat) ?? 0) + line.amount;

    if (!Number.isSafeInteger(sum)) {
      return false;
    }

    sums.set(line.stat, sum);
  }

  return [...sums.values()].every((value) => Math.abs(value) <= amount);
}

function isWeightValid(entries: ReadonlyArray<{ readonly weight: number }>) {
  return entries.reduce((sum, entry) => sum + entry.weight, 0) <= MAX_WEIGHT;
}

function areItemsValid(content: ContentDocument, solo: ReadonlyArray<string>) {
  const items = content.items;
  const counted = content.counted;
  const bases = items.bases;
  const affixes = items.affixes;
  const rarities = items.rarities;
  const crafts = items.crafts;

  // a class may outlive its last base, because players keep the items
  const classes = new Set(content.gear.slots.flatMap((slot) => slot.takes));

  const known = (value: string) => classes.has(value);

  return (
    isUnique([...bases, ...counted].map((item) => item.name)) &&
    isUnique(affixes.map((item) => item.name)) &&
    isUnique(crafts.map((item) => item.name)) &&
    isUnique(rarities.map((item) => item.name)) &&
    isWeightValid(rarities) &&
    rarities.every((rarity) => rarity.least <= rarity.most) &&
    isWeightValid(affixes) &&
    affixes.every(
      (affix) =>
        affix.fits.every((value) => known(value)) &&
        affix.line.least <= affix.line.most &&
        affix.line.most - affix.line.least <= amount,
    ) &&
    crafts.every(
      (craft) =>
        solo.some(
          (folder) => craft.name.startsWith(`${folder}/`) && craft.name.length > folder.length + 1,
        ) &&
        craft.fits.every((value) => known(value)) &&
        isUnique(craft.price.map((count) => count.name)) &&
        craft.price.every((count) =>
          counted.some((thing) => thing.name === count.name && count.amount <= thing.most),
        ) &&
        craft.change.affixes.every((name) => affixes.some((affix) => affix.name === name)),
    )
  );
}

function isGearValid(content: ContentDocument) {
  const gear = content.gear;

  const classes = new Set(gear.slots.flatMap((slot) => slot.takes));

  const emptyLines = gear.slots.flatMap((slot) => slot.emptyLines);
  const levelsGained = buildProgress(MAX_XP).level - 1;

  return (
    isUnique(gear.slots.map((slot) => slot.id)) &&
    isUnique(gear.skills.map((skill) => skill.id)) &&
    content.items.bases.every((base) => classes.has(base.class)) &&
    [0, levelsGained].every((levels) =>
      areTotalsValid(
        [
          ...content.avatar.lines.map((line) => ({
            stat: line.stat,
            amount: line.amount + levels * line.perLevel,
          })),
          ...emptyLines,
        ],
        0,
      ),
    )
  );
}

// a player reads each line of the avatar, of an item, and of a slot while it is empty
function areStatsTitled(content: ContentDocument) {
  const items = content.items;

  const titled = new Set(content.stats.map((stat) => stat.name));

  const shown = [
    ...content.avatar.lines,
    ...items.bases.flatMap((base) => base.lines),
    ...items.affixes.map((affix) => affix.line),
    ...content.gear.slots.flatMap((slot) => slot.emptyLines),
  ];

  return (
    isUnique(content.stats.map((stat) => stat.name)) && shown.every((line) => titled.has(line.stat))
  );
}

// a player sees each effect that a stat of the content belongs to
function areEffectsTitled(content: ContentDocument) {
  const ids = content.effects.map((effect) => effect.id);

  return (
    isUnique(ids) &&
    content.stats.every((stat) => {
      const owner = getOwner(stat.name);

      return owner === 'fight' || ids.includes(owner);
    })
  );
}

function areDropsValid(content: ContentDocument) {
  const encounter = content.encounter;
  const items = content.items;
  const drops = content.drops;
  const counted = content.counted;

  if (!isUnique(drops.map((list) => list.enemy))) {
    return false;
  }

  const marks = new Set<string>();
  const requirements = new Map<string, string | null>();

  for (const group of drops) {
    const enemy = group.enemy;
    const gives = group.gives;

    if (
      !encounter.archetypes.some((candidate) => candidate.id === enemy) ||
      !isUnique(gives.map((line) => line.name))
    ) {
      return false;
    }

    for (const line of gives) {
      if (requirements.has(line.name) && requirements.get(line.name) !== line.needs) {
        return false;
      }

      requirements.set(line.name, line.needs);

      if (line.kind === 'item') {
        if (line.needs !== null || !items.bases.some((base) => base.name === line.name)) {
          return false;
        }

        continue;
      }

      const thing = counted.find((candidate) => candidate.name === line.name);

      if (!thing || line.least > line.most || line.most > thing.most) {
        return false;
      }

      if (line.needs !== null) {
        if (thing.trades || !counted.some((mark) => mark.name === line.needs && !mark.trades)) {
          return false;
        }

        marks.add(line.needs);
      }
    }
  }

  return marks.size <= 20;
}

function matchesHistory(
  content: ContentDocument,
  previous: ReadonlyArray<ContentDocument>,
  active: ReadonlyArray<ContentDocument>,
  faucets: ReadonlyArray<string>,
) {
  const trades = new Map(content.counted.map((thing) => [thing.name, thing.trades]));

  if (!faucets.every((name) => trades.has(name))) {
    return false;
  }

  const needs = new Map<string, string | null>();
  const marks = new Set<string>();
  const taking = new Set([content, ...active]);

  for (const version of [...taking, ...previous]) {
    for (const thing of version.counted) {
      if (trades.has(thing.name) && trades.get(thing.name) !== thing.trades) {
        return false;
      }
    }

    for (const line of version.drops.flatMap((list) => list.gives)) {
      if (line.kind !== 'count') {
        continue;
      }

      if (needs.has(line.name) && needs.get(line.name) !== line.needs) {
        return false;
      }

      needs.set(line.name, line.needs);

      if (taking.has(version) && line.needs !== null) {
        marks.add(line.needs);
      }
    }
  }

  return marks.size <= 20;
}
