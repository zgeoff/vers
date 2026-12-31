import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';
import { implement } from '@orpc/server';
import type { FightMoment } from '@vers/fight';
import type { FightSample } from '@vers/rules';
import { buildFightSample, hasPlayableEnemies, runWorkshopSample } from '@vers/rules/workshop';
import invariant from 'tiny-invariant';
import { contract } from './contract';
import { buildFigures } from './fights/build-figures';
import { createTrace } from './fights/create-trace';
import type { Code, End, Sample } from './types';

const procedures = implement(contract).fight;

export function createWorkshopRouter(code: Code) {
  return {
    fight: {
      play: procedures.play.handler((options) => {
        const input = options.input;
        const errors = options.errors;
        const side = buildSide(input, errors);
        const samples = collectSamples(side, input.fights);
        const ends: Record<End, number> = { won: 0, death: 0, 'time-limit': 0, 'event-limit': 0 };
        const lookAt: { won: Array<number>; lost: Array<number> } = { won: [], lost: [] };

        for (const [index, sample] of samples.entries()) {
          ends[sample.end]++;

          const list = sample.end === 'won' ? lookAt.won : lookAt.lost;

          if (list.length < 3) {
            list.push(index);
          }
        }

        const ran = {
          ...code,
          command: 'fight play',
          input: { ...side.input, fights: input.fights },
          contentHashes: [side.hash],
        };

        return { ran, figures: buildFigures(samples).first, ends, lookAt };
      }),
      compare: procedures.compare.handler((options) => {
        const input = options.input;
        const errors = options.errors;
        const { secondContent, secondBuild, ...base } = input;

        if (!secondContent && !secondBuild) {
          throw errors.SIDES_EQUAL();
        }

        const first = buildSide(base, errors);

        const second = buildSide(
          {
            ...base,
            activity: first.input.activity,
            content: secondContent ?? base.content,
            build: secondBuild ?? base.build,
          },
          errors,
        );

        const left = collectSamples(first, input.fights);
        const right = collectSamples(second, input.fights);

        const ran = {
          ...code,
          command: 'fight compare',
          input: { ...first.input, fights: input.fights, secondBuild: second.input.build },
          contentHashes: [first.hash, second.hash],
        };

        return {
          ran,
          ...buildFigures(left, right),
          onlyFirstWon: pickWins(left, right),
          onlySecondWon: pickWins(right, left),
        };
      }),
      explain: procedures.explain.handler((options) => {
        const input = options.input;
        const errors = options.errors;
        const side = buildSide(input, errors);
        const trace = createTrace(input.moments);
        const result = side.play(input.fight, trace.onMoment);
        const sample = toSample(result);

        const ran = {
          ...code,
          command: 'fight explain',
          input: { ...side.input, fight: input.fight, moments: input.moments },
          contentHashes: [side.hash],
        };

        return {
          ran,
          end: sample.end,
          seconds: sample.seconds,
          damage: [...sample.damage],
          lifeLeft: result.lifeMilli / 1000,
          ...trace.buildTrace(result.maxLifeMilli / 1000),
        };
      }),
    },
  };
}

type Options = Parameters<Parameters<typeof procedures.play.handler>[0]>[0];

type Input = Omit<Options['input'], 'fights'>;

function buildSide(request: Input, errors: Options['errors']) {
  const content = request.content.document;
  const build = request.build;
  const pool = request.pool;
  const difficulty = request.difficulty;
  const seed = request.seed;
  const selected = request.activity ?? content.activities[0]?.id;

  if (selected === undefined || !content.activities.some((entry) => entry.id === selected)) {
    throw errors.ACTIVITY_UNKNOWN({
      data: { activities: content.activities.map((entry) => entry.id) },
    });
  }

  if (!content.encounter.pools.some((entry) => entry.id === pool)) {
    throw errors.POOL_UNKNOWN({
      data: { pools: content.encounter.pools.map((entry) => entry.id) },
    });
  }

  if (!hasPlayableEnemies({ content, pool, difficulty })) {
    throw errors.FIGHT_REFUSED({
      data: { reason: 'Enemy life must reach one point at this difficulty.' },
    });
  }

  const hash = formatHash(request.content.canonical);
  const { skills, ...base } = build;

  const input = {
    build: skills ? { ...base, skills } : base,
    pool,
    difficulty,
    activity: selected,
    seed,
  };

  const standardEnemies = content.encounter.archetypes.every((enemy) => enemy.lines.length === 0);

  const play = (index: number, onMoment?: (moment: FightMoment) => void) => {
    const fightSeed = formatHash(`vers/workshop-fight/v1|${seed}|${index}`).slice(0, 32);
    const fields = { content, pool, activity: input.activity, fightSeed };

    const sample =
      standardEnemies &&
      !onMoment &&
      (difficulty === 1 || difficulty === 100) &&
      build.level === difficulty &&
      build.lines.length === 0 &&
      !build.skills &&
      build.intoLevelPercent === 50
        ? buildFightSample({ ...fields, difficulty })
        : runWorkshopSample({ ...fields, difficulty }, build, onMoment);

    if (sample.kind === 'refused') {
      throw errors.FIGHT_REFUSED({ data: { reason: sample.reason } });
    }

    return sample;
  };

  return { input, hash, play };
}

function formatHash(message: string) {
  return bytesToHex(sha256(utf8ToBytes(message)));
}

function collectSamples(side: ReturnType<typeof buildSide>, count: number) {
  return Array.from({ length: count }, (_, index) => toSample(side.play(index)));
}

function toSample(result: Extract<FightSample, { kind: 'played' }>): Sample {
  const outcome = result.outcome;
  const end = outcome.end === 'won' ? 'won' : outcome.cause;

  invariant(end);

  return {
    end,
    seconds: outcome.atMs / 1000,
    lifeLeftPercent: (result.lifeMilli * 100) / result.maxLifeMilli,
    chargedMs: result.chargedMs,
    xp: result.xpChange,
    damage: result.damage.map((line) => ({
      by: line.by,
      from: line.from,
      points: line.lostMilli / 1000,
    })),
    drops: result.drops.reduce(
      (total, line) =>
        total + (line.rolls * line.chanceMillionths * (line.least + line.most)) / 2_000_000,
      0,
    ),
  };
}

function pickWins(side: Array<Sample>, other: Array<Sample>) {
  const indices = side.flatMap((sample, index) =>
    sample.end === 'won' && other[index]?.end !== 'won' ? [index] : [],
  );

  return { count: indices.length, fights: indices.slice(0, 5) };
}
