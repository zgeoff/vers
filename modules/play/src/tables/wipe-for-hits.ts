import type { Migration } from '@vers/sqlite';
import { wipePlay } from './wipe-play';

export const wipeForHits: Migration = {
  number: 14,
  name: 'wipe-9',
  up(all) {
    wipePlay(all);
    all('DELETE FROM play_rights', []);
    all('UPDATE play_avatars SET settled_open_entry_id = NULL', []);

    const [newest] = all(
      `SELECT v.number, c.document FROM play_rules_versions v
        JOIN play_contents c ON c.version = v.content_version ORDER BY v.number DESC LIMIT 1`,
      [],
    );

    if (!newest) {
      return;
    }

    const document: unknown = JSON.parse(String(newest['document']));

    if (!hasFixedHits(document)) {
      return;
    }

    const [last] = all('SELECT MAX(CAST(version AS INTEGER)) AS version FROM play_contents', []);
    const contentVersion = String(Number(last?.['version']) + 1);

    all('INSERT INTO play_contents VALUES (?, ?)', [
      contentVersion,
      JSON.stringify({ ...buildRangedContent(document), contentVersion }),
    ]);

    // the next version is made from the newest one's content
    all('UPDATE play_rules_versions SET content_version = ? WHERE number = ?', [
      contentVersion,
      newest['number'] ?? null,
    ]);
  },
};

interface FixedSkill {
  readonly damageMilli: number;
}

interface FixedEnemy {
  readonly baseLife: number;
  readonly baseXP: number;
  readonly skills: ReadonlyArray<FixedSkill>;
}

interface FixedContent {
  readonly stats: ReadonlyArray<{ readonly name: string }>;
  readonly encounter: {
    readonly archetypes: ReadonlyArray<FixedEnemy>;
    readonly tuning: { readonly difficultyScalingFactor: number };
  };
  readonly gear: { readonly skills: ReadonlyArray<FixedSkill> };
}

function hasFixedHits(document: unknown): document is FixedContent {
  return (
    typeof document === 'object' &&
    document !== null &&
    !('avatar' in document) &&
    'stats' in document &&
    'gear' in document &&
    'encounter' in document
  );
}

// The same fights as before: each hit's range is the one number it had, and the avatar's life is what
// the rules gave it. An enemy grew by its whole strength with each point of difficulty.
function buildRangedContent(document: FixedContent): object {
  const encounter = document.encounter;
  const { difficultyScalingFactor: factor, ...tuning } = encounter.tuning;
  const isLifeTitled = document.stats.some((stat) => stat.name === 'fight/life');

  return {
    ...document,
    avatar: { lines: [{ stat: 'fight/life', amount: 200_000, perLevel: 20_000 }] },
    stats: [
      ...document.stats,
      ...(isLifeTitled ? [] : [{ name: 'fight/life', title: 'life', unit: 'points' }]),
    ],
    encounter: {
      ...encounter,
      archetypes: encounter.archetypes.map((enemy) => buildRangedEnemy(enemy, factor)),
      tuning: { ...tuning, growthPercent: 100 },
    },
    gear: {
      ...document.gear,
      skills: document.gear.skills.map((skill) => buildRangedSkill(skill, 1)),
    },
  };
}

function buildRangedEnemy(enemy: FixedEnemy, factor: number) {
  return {
    ...enemy,
    baseLife: enemy.baseLife * factor,
    baseXP: enemy.baseXP * factor,
    skills: enemy.skills.map((skill) => buildRangedSkill(skill, factor)),
  };
}

function buildRangedSkill(skill: FixedSkill, factor: number) {
  const { damageMilli, ...rest } = skill;

  return { ...rest, leastMilli: damageMilli * factor, mostMilli: damageMilli * factor };
}
