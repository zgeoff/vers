import { implement } from '@orpc/server';
import type { FightMoment } from '@vers/fight';
import { buildFightSample, hasPlayableEnemies, runWorkshopSample } from '@vers/rules/workshop';
import { buildSchema, contract } from '@vers/workshop-contract';
import invariant from 'tiny-invariant';
import { checkBuild } from '../input/check-build';
import { checkContent } from '../input/check-content';
import { createInputError } from '../input/create-input-error';
import { buildRangeValues } from '../numbers/build-range-values';
import { collectNumbers } from '../numbers/collect-numbers';
import { pickClosestPaths } from '../numbers/pick-closest-paths';
import { replaceNumber } from '../numbers/replace-number';
import type { Code, End, Sample } from '../types';
import { buildFightSeed } from './build-fight-seed';
import { buildFigures } from './build-figures';
import { createTrace } from './create-trace';
import { hashText } from './hash-text';
import { toSample } from './to-sample';

const procedures = implement(contract).fight;

// The page runs these in its own worker, with no drafts and no game to reach.
export function createFightProcedures(code: Code) {
  const buildRan = (command: string, contentHashes: Array<string>) => ({
    command,
    commit: code.commit,
    rulesHash: code.rulesHash,
    contentHashes,
  });

  return {
    play: procedures.play.handler((options) => {
      const input = options.input;
      const side = buildSide(input, options.errors);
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
        ...buildRan('fight play', [side.hash]),
        input: { ...side.input, fights: input.fights },
      };

      return { ran, figures: buildFigures(samples).first, ends, lookAt };
    }),
    compare: procedures.compare.handler((options) => {
      const input = options.input;
      const errors = options.errors;
      const { secondContent, secondBuild, ...base } = input;
      const first = buildSide(base, errors);

      if (!secondContent && !secondBuild) {
        throw errors.SIDES_EQUAL();
      }

      const second = buildSide(
        {
          ...base,
          activity: first.input.activity,
          content: secondContent ?? base.content,
          build: secondBuild ?? base.build,
        },
        errors,
        {
          content: secondContent ? 'secondContent' : 'content',
          build: secondBuild ? 'secondBuild' : 'build',
        },
      );

      const left = collectSamples(first, input.fights);
      const right = collectSamples(second, input.fights);

      const ran = {
        ...buildRan('fight compare', [first.hash, second.hash]),
        input: { ...first.input, fights: input.fights, secondBuild: second.input.build },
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
      const side = buildSide(input, options.errors);
      const trace = createTrace(input.moments);
      const result = side.play(input.fight, trace.onMoment);
      const sample = toSample(result);

      const ran = {
        ...buildRan('fight explain', [side.hash]),
        input: { ...side.input, fight: input.fight, moments: input.moments },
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
    sweep: procedures.sweep.handler((options) => {
      const { change, ...input } = options.input;
      const errors = options.errors;
      const side = buildSide(input, errors);

      const paths = [
        ...collectNumbers(input.content),
        ...collectNumbers(side.input.build, 'build'),
      ].map((entry) => entry.path);

      if (!paths.includes(change.path)) {
        throw errors.CHANGE_UNKNOWN({ data: { paths: pickClosestPaths(paths, change.path) } });
      }

      const points = buildRangeValues(change).map((value) => {
        const changed = replaceInput(input, change.path, value);
        const samples = collectSamples(buildSide(changed, errors), input.fights);

        return { value, figures: buildFigures(samples).first };
      });

      const ran = {
        ...buildRan('fight sweep', [side.hash]),
        input: { ...side.input, fights: input.fights, change },
      };

      return { ran, points };
    }),
  };
}

type Options = Parameters<Parameters<typeof procedures.play.handler>[0]>[0];

type Input = Omit<Options['input'], 'fights'>;

// where the request holds each part, for the message about a bad one
const FIELDS = { content: 'content', build: 'build' };

function buildSide(request: Input, errors: Options['errors'], fields = FIELDS) {
  const parsed = checkContent(request.content, fields.content);
  const content = parsed.document;
  const build = checkBuild(request.build, fields.build);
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

  const isPlayable = hasPlayableEnemies({ content, pool, difficulty });
  const hash = hashText(parsed.canonical);
  const { skills, ...base } = request.build;

  const input = {
    build: skills ? { ...base, skills } : base,
    pool,
    difficulty,
    activity: selected,
    seed,
  };

  const standardEnemies = content.encounter.archetypes.every((enemy) => enemy.lines.length === 0);

  const play = (index: number, onMoment?: (moment: FightMoment) => void) => {
    // refused here, because a sweep never plays the number that it replaces
    if (!isPlayable) {
      throw errors.FIGHT_REFUSED({
        data: { reason: 'Enemy life must reach one point at this difficulty.' },
      });
    }

    const fightSeed = buildFightSeed(seed, index);
    const sample = { content, pool, activity: input.activity, fightSeed };

    const result =
      standardEnemies &&
      !onMoment &&
      (difficulty === 1 || difficulty === 100) &&
      build.level === difficulty &&
      build.lines.length === 0 &&
      !build.skills &&
      build.intoLevelPercent === 50
        ? buildFightSample({ ...sample, difficulty })
        : runWorkshopSample({ ...sample, difficulty }, build, onMoment);

    if (result.kind === 'refused') {
      throw errors.FIGHT_REFUSED({ data: { reason: result.reason } });
    }

    return result;
  };

  return { input, hash, play };
}

function collectSamples(side: ReturnType<typeof buildSide>, count: number) {
  return Array.from({ length: count }, (_, index) => toSample(side.play(index)));
}

function pickWins(side: Array<Sample>, other: Array<Sample>) {
  const indices = side.flatMap((sample, index) =>
    sample.end === 'won' && other[index]?.end !== 'won' ? [index] : [],
  );

  return { count: indices.length, fights: indices.slice(0, 5) };
}

function replaceInput(input: Input, path: string, value: number): Input {
  if (!path.startsWith('build.')) {
    const content = replaceNumber(input.content, path, value);

    invariant(content, 'Expected a number of the content');

    return { ...input, content };
  }

  const build = buildSchema.safeParse(
    replaceNumber(input.build, path.slice('build.'.length), value),
  );

  if (!build.success) {
    throw createInputError(
      build.error.issues.map((issue) => ({
        path: ['change'],
        message: `At ${value}: ${issue.message}`,
      })),
    );
  }

  return { ...input, build: build.data };
}
