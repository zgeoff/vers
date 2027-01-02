import type { FightMoment, StageInput } from '@vers/fight';
import { areEnemiesAlive, createFightOpener } from '@vers/play/content-check';
import type { ContentDocument, RulesFile } from '@vers/rules';
import { resolveEffectStats, resolveThreshold } from '@vers/rules/tools';
import invariant from 'tiny-invariant';
import type { FightBuild } from '../input/types';
import type { PlayedFight } from '../types';
import { createDamageLog } from './create-damage-log';

interface FightSetup {
  readonly content: ContentDocument;
  readonly activity: string;

  // of the activity's run, from 1
  readonly stage: number;
  readonly pool: string;
  readonly difficulty: number;
  readonly build: FightBuild;
}

type FightAnswer = PlayedFight | { readonly kind: 'refused'; readonly reason: string };

type PlayFight = (seed: string, onMoment?: (moment: FightMoment) => void) => FightAnswer;

// for the parts that hold for every fight of the place
const FIRST_SEED = '0'.repeat(32);
const effectStats = resolveEffectStats();

// The fights of one build in one place, for any build and difficulty. Each goes through the
// functions that a map fight goes through. The game's own entries give its XP and its time.
export function createFighter(rules: RulesFile, setup: FightSetup): PlayFight {
  const content = setup.content;
  const difficulty = setup.difficulty;
  const build = setup.build;
  const activity = content.activities.find((entry) => entry.id === setup.activity);
  const poolIndex = content.encounter.pools.findIndex((entry) => entry.id === setup.pool);
  const pool = content.encounter.pools[poolIndex];
  const policy = activity?.stages[setup.stage - 1];

  invariant(activity && policy && pool, 'Expected a place of the content');

  const xp = resolveXP(rules, build);

  if (xp === undefined) {
    return () => ({ kind: 'refused', reason: 'No XP gives the build that level.' });
  }

  // a fight rolls its rare enemies seldom, so look at every enemy of the pool
  const isPlayable = pool.entries.every((entry) =>
    areEnemiesAlive(
      rules.buildEncounter({
        content,
        policy,
        pool: { id: pool.id, entries: [entry] },
        difficulty,
        seed: FIRST_SEED,
      }),
    ),
  );

  if (!isPlayable) {
    return () => ({
      kind: 'refused',
      reason: 'Enemy life must reach one point at this difficulty.',
    });
  }

  const openFight = createFightOpener(rules, content, {
    activity: activity.id,
    stage: setup.stage,
    poolIndex,
    difficulty,
    xp,
    marks: [],
    worn: build.worn,
  });

  const opened = openFight(FIRST_SEED);

  if (opened.kind === 'refused') {
    return () => opened;
  }

  const avatars = opened.input.avatars.map((avatar) => applyBuild(avatar, build));

  if (avatars.some((avatar) => avatar.condition.lifeMilli < 1000)) {
    return () => ({ kind: 'refused', reason: 'The build must have one point of life.' });
  }

  const playFight: PlayFight = (seed, onMoment) => {
    const encounter = rules.buildEncounter({ content, policy, pool, difficulty, seed });
    const input = { avatars, encounter, maximumMs: activity.maximumMs, seed };
    const log = createDamageLog(effectStats, () => stage?.readSnapshot().fighters ?? []);

    const stage = startStage(rules, input, (moment) => {
      log.onMoment(moment);
      onMoment?.(moment);
    });

    if (!stage) {
      return { kind: 'refused', reason: 'malformed' };
    }

    stage.advance(activity.maximumMs);

    const core = opened.answer.core;
    const closed = rules.applyEntry({ ...opened.context, stage }, core, opened.closing);

    if (closed.kind === 'refused') {
      return closed;
    }

    const outcome = stage.readOutcome();
    const [fighter] = stage.readSnapshot().fighters;

    invariant(fighter, 'Expected the avatar');

    return {
      kind: 'played',
      outcome,
      lifeMilli: fighter.lifeMilli,
      maxLifeMilli: fighter.maxLifeMilli,
      chargedMs: opened.answer.playedMs + closed.playedMs,
      xpChange: closed.core.xp - core.xp,
      damage: log.collectDamage(),
      drops: outcome.total.drops.flatMap((group) =>
        collectChances(content, group.enemy, group.count),
      ),
    };
  };

  return playFight;
}

function resolveXP(rules: RulesFile, build: FightBuild) {
  const start = resolveThreshold(build.level, rules);
  const next = resolveThreshold(build.level + 1, rules) ?? start;

  return start === undefined || next === undefined
    ? undefined
    : start + Math.floor(((next - start) * build.intoLevelPercent) / 100);
}

type Avatar = StageInput['avatars'][number];

// puts the build's lines on top of those of the level and the worn items, and its skills in place of
// the starting ones
function applyBuild(starter: Avatar, build: FightBuild): Avatar {
  const lifeMilli = build.lines.reduce(
    (life, line) => (line.stat === 'fight/life' ? life + line.amount : life),
    starter.condition.lifeMilli,
  );

  return {
    build: {
      level: starter.build.level,
      lines: [...starter.build.lines, ...build.lines],
      skills: build.skills ?? starter.build.skills,
    },
    condition: { lifeMilli },
  };
}

// The engine checks a build's skill numbers and stat totals when a stage starts. An error from the
// fight itself still gets out.
function startStage(rules: RulesFile, input: StageInput, onMoment: (moment: FightMoment) => void) {
  try {
    return rules.createStage(input, { onMoment });
  } catch {
    return null;
  }
}

function collectChances(content: ContentDocument, enemy: string, rolls: number) {
  const gives = content.drops.find((group) => group.enemy === enemy)?.gives ?? [];

  return gives
    .filter((line) => line.needs === null)
    .map((line) => ({
      rolls,
      chanceMillionths: line.chance,
      least: line.kind === 'count' ? line.least : 1,
      most: line.kind === 'count' ? line.most : 1,
    }));
}
