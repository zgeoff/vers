import { hashStageState } from '@vers/chain';
import invariant from 'tiny-invariant';
import { isDefined } from '../define-effect';
import type {
  FightEffect,
  FightEvent,
  FightMoment,
  FightMove,
  Hit,
  Stage,
  StageInput,
  StageOptions,
  StageOutcome,
} from '../types';
import { buildFighter } from './build-fighter';
import { buildSnapshot, toMs } from './build-snapshot';
import { createQueue } from './create-queue';
import { createRolls } from './create-rolls';
import { createTally } from './create-tally';
import type { Copy, Fighter, Reaction, Work } from './types';

export function createLoop(
  effects: ReadonlyArray<FightEffect>,
  input: StageInput,
  options: StageOptions = {},
): { stage: Stage; work: Work } {
  const maximumMs = input.maximumMs;
  const seed = input.seed;
  const listener = options.onMoment;
  let advancing = false;
  let failure: { error: unknown } | undefined;

  const notify = (moment: FightMoment) => {
    if (failure) {
      return;
    }

    try {
      listener?.(moment);
    } catch (error) {
      failure = { error };
    }
  };

  const onMoment = listener ? notify : undefined;

  const checkListener = () => {
    if (failure) {
      const error = failure.error;

      failure = undefined;
      throw error;
    }
  };

  invariant(
    Number.isInteger(maximumMs) && maximumMs > 0 && maximumMs <= 7_200_000,
    'Invalid stage duration',
  );

  invariant(/^[\da-f]{32}$/u.test(seed), 'Invalid fight seed');
  invariant(input.avatars.length > 0 && input.avatars.length <= 8, 'Expected 1 to 8 avatars');

  const avatars = input.avatars.map((avatar, index) =>
    buildFighter(avatar.build, `avatar-${index}`, undefined, avatar.condition.lifeMilli),
  );

  const waves = input.encounter.waves;

  invariant(waves.length > 0 && waves.length <= 999, 'Expected 1 to 999 waves');

  const rounds = waves.map((wave, index) => {
    invariant(wave.length, 'Empty wave');

    return wave.map((enemy, slot) => buildFighter(enemy, `wave-${index}-enemy-${slot}`, enemy));
  });

  const active = [...effects];

  active.sort((left, right) => (left.id < right.id ? -1 : 1));

  invariant(new Set(active.map((effect) => effect.id)).size === active.length, 'Duplicate effect');

  const factories = active.map((effect) => {
    invariant(isDefined(effect), 'Use defineEffect');

    return effect.createCopy;
  });

  const known = new Map<string, Fighter>();

  const maximumUs = maximumMs * 1000;
  const work = { entries: 0, calls: 0, sequences: 0 };
  const rolls = createRolls(seed, work);
  const queue = createQueue();
  const tally = createTally();
  let atLastWave = tally.read();
  let end: StageOutcome['end'] = 'running';
  let cause: StageOutcome['cause'] = null;
  let atUs = 0;
  let cleared = 0;
  let wave = 0;
  let enemies: Array<Fighter> = [];
  let fighters: Array<Fighter> = [];
  let enemiesLeft = rounds.reduce((total, round) => total + round.length, 0);
  let pending = 0;
  let hitID = 0;
  let started = false;
  let steps: Array<{ atMs: number; result: string }> = [];

  const join = (fighter: Fighter) => {
    known.set(fighter.id, fighter);

    fighter.copies = factories.map((createCopy) => createCopy());
  };

  const getFighter = (id: string) => {
    const fighter = known.get(id);

    invariant(fighter, `Unknown fighter: ${id}`);

    return fighter;
  };

  const begin = () => {
    wave = cleared;

    const round = rounds[wave];

    invariant(round);

    enemies = round;

    for (const enemy of enemies) {
      join(enemy);
    }

    fighters = [...avatars, ...enemies];

    if (started) {
      onMoment?.({ kind: 'wave-began', wave, atUs });
    }

    send({ kind: 'wave-started', wave });

    for (const fighter of fighters) {
      if (fighter.lifeMilli > 0) {
        bookUse(fighter, 0);
      }
    }
  };

  const send = (event: FightEvent) => {
    pending++;

    queue.book(Math.min(maximumUs, atUs + 1), 2, () => {
      pending--;

      deliver(event);

      if (event.kind === 'died') {
        getFighter(event.who).hears = false;
      }
    });
  };

  const bookUse = (fighter: Fighter, index: number) => {
    const skill = fighter.skills[index];

    invariant(skill);

    fighter.skill = index;
    fighter.readyAtUs = atUs + skill.attackMs * 1000;

    const bookedWave = wave;

    queue.book(fighter.readyAtUs, 3 + fighter.side, () => {
      if (fighter.lifeMilli === 0 || bookedWave !== wave) {
        return;
      }

      const target = (fighter.side === 0 ? enemies : avatars).find(
        (candidate) => candidate.lifeMilli > 0,
      );

      if (!target) {
        return;
      }

      bookUse(fighter, (index + 1) % fighter.skills.length);

      const by = fighter.id;

      const hit = {
        id: ++hitID,
        by,
        to: target.id,
        skill: skill.id,
        damageMilli: Math.max(0, skill.damageMilli + (fighter.stats.get('fight/damage') ?? 0)),
      };

      onMoment?.({ kind: 'skill-used', by, skill: skill.id, atUs });
      send({ kind: 'skill-used', by, skill: skill.id });
      damage(target, by, hit.damageMilli, hit);
    });
  };

  const damage = (target: Fighter, by: string, amountMilli: number, source: Hit | string) => {
    if (target.lifeMilli === 0) {
      return;
    }

    const lostMilli = Math.min(amountMilli, target.lifeMilli);

    target.lifeMilli -= lostMilli;

    const leftMilli = target.lifeMilli;

    if (typeof source === 'string') {
      onMoment?.({
        kind: 'hurt',
        effect: source,
        by,
        to: target.id,
        lost: { lostMilli, leftMilli },
        atUs,
      });
    } else {
      onMoment?.({
        kind: 'hit-finished',
        hit: { ...source },
        lost: { lostMilli, leftMilli },
        atUs,
      });

      send({ kind: 'hit-finished', hit: source, lostMilli });
    }

    if (leftMilli === 0) {
      if (target.side === 1) {
        enemiesLeft--;

        tally.kill(target);
      }

      onMoment?.({ kind: 'died', who: target.id, by, atUs });
      send({ kind: 'died', who: target.id, by });
    }
  };

  const react = (fighter: Fighter, copy: Copy, event: FightEvent) => {
    work.calls++;

    return copy.react(event, {
      self: fighter.id,
      readStat: (who, stat) => getFighter(who).stats.get(stat) ?? 0,
      roll: (name) => rolls.roll(fighter.id, copy.id, event, name),
    });
  };

  const applyAnswer = (fighter: Fighter, copy: Copy, reaction: Reaction) => {
    reaction.applyState();

    const answer = reaction.answer;
    const wakeAfterUs = answer.wakeAfterUs;
    const figures = answer.figures;

    if (figures) {
      for (const figure of figures) {
        tally.addFigure(figure);
      }
    }

    if (wakeAfterUs !== undefined) {
      invariant(
        Number.isSafeInteger(wakeAfterUs) &&
          Number.isSafeInteger(atUs + wakeAfterUs) &&
          wakeAfterUs >= 1,
        'Invalid timer',
      );

      const booking = queue.book(atUs + wakeAfterUs, fighter.side, () => {
        if (copy.wake !== booking || !fighter.lifeMilli) {
          return;
        }

        copy.wake = null;

        const wake = react(fighter, copy, { kind: 'woke' });

        if (wake) {
          applyAnswer(fighter, copy, wake);
          applyMoves(copy.id, wake.answer.moves);
        }
      });

      copy.wake = booking;
    }
  };

  const applyMoves = (effect: string, moves?: ReadonlyArray<FightMove>) => {
    if (!moves) {
      return;
    }

    for (const move of moves) {
      const by = move.by;
      const to = move.to;
      const amountMilli = move.amountMilli;

      getFighter(by);
      invariant(Number.isSafeInteger(amountMilli) && amountMilli >= 0, 'Invalid hurt');
      damage(getFighter(to), by, amountMilli, effect);
    }
  };

  const deliver = (event: FightEvent) => {
    if (active.length === 0) {
      return;
    }

    Object.freeze(event);

    if (event.kind === 'hit-finished') {
      Object.freeze(event.hit);
    }

    const answers: Array<{ fighter: Fighter; copy: Copy; reaction: Reaction }> = [];

    for (const fighter of fighters) {
      if (!fighter.hears) {
        continue;
      }

      for (const copy of fighter.copies) {
        if (work.calls === 10_000_000) {
          break;
        }

        const reaction = react(fighter, copy, event);

        if (reaction) {
          answers.push({ fighter, copy, reaction });
        }
      }
    }

    for (const answer of answers) {
      applyAnswer(answer.fighter, answer.copy, answer.reaction);
    }

    for (const answer of answers) {
      applyMoves(answer.copy.id, answer.reaction.answer.moves);
    }
  };

  const record = () => {
    const total = tally.read();
    const atMs = toMs(atUs);

    const result = hashStageState({
      atMs,
      drops: total.drops,
      end,
      life: avatars.map((avatar) => avatar.lifeMilli),
      rng: rolls.getState(),
      waves: cleared,
      xp: total.xp,
    });

    steps.push({ atMs, result });
  };

  const finish = (reason: StageOutcome['cause']) => {
    cause = reason;
    end = reason === null ? 'won' : 'defeated';

    record();
  };

  const checkEnd = () => {
    const limited = work.entries === 1_000_000 || work.calls === 10_000_000;

    if (pending && !limited) {
      return;
    }

    if (!avatars.some((avatar) => avatar.lifeMilli > 0)) {
      finish('death');

      return;
    }

    if (!enemies.some((enemy) => enemy.lifeMilli > 0)) {
      tally.clear(enemies);

      atLastWave = tally.read();
      cleared++;
      onMoment?.({ kind: 'wave-cleared', wave, atUs });
      record();

      if (cleared === rounds.length) {
        finish(null);

        return;
      }

      if (!limited && atUs === maximumUs) {
        finish('time-limit');

        return;
      }

      if (!limited) {
        begin();
      }
    }

    if (limited) {
      finish('event-limit');
    }
  };

  const isRunning = () => end === 'running';

  const play = (untilMs: number) => {
    if (end !== 'running') {
      return;
    }

    invariant(Number.isSafeInteger(untilMs), 'Invalid advance time');

    if (!started) {
      started = true;
      onMoment?.({ kind: 'wave-began', wave, atUs });
      checkListener();
    }

    const untilUs = Math.min(maximumMs, untilMs) * 1000;

    while (isRunning()) {
      const next = queue.nextAtUs();

      invariant(next !== undefined);

      if (next > untilUs) {
        atUs = untilUs;
        break;
      }

      atUs = next;
      work.entries++;

      queue.take().act();

      if (end === 'running') {
        checkEnd();
      }

      checkListener();
    }
  };

  const advance = (untilMs: number) => {
    if (advancing || untilMs * 1000 < atUs) {
      return [];
    }

    advancing = true;

    try {
      play(untilMs);

      const result = steps;

      steps = [];

      return result;
    } finally {
      advancing = false;
    }
  };

  for (const avatar of avatars) {
    join(avatar);
  }

  begin();

  queue.book(maximumUs, 5, () => {
    finish('time-limit');
  });

  const stage: Stage = {
    advance,
    readOutcome: () => ({
      end,
      cause,
      atMs: toMs(atUs),
      total: tally.read(),
      atLastWave: {
        xp: atLastWave.xp,
        drops: atLastWave.drops.map((drop) => ({ enemy: drop.enemy, count: drop.count })),
        figures: atLastWave.figures.map((figure) => ({
          name: figure.name,
          subject: figure.subject,
          amount: figure.amount,
        })),
      },
    }),
    readSnapshot: () => ({
      atMs: toMs(atUs),
      wave,
      waves: rounds.length,
      enemiesLeft,
      total: tally.read(),
      fighters: fighters.map((fighter) => buildSnapshot(fighter, atUs, end === 'running')),
    }),
  };

  return { stage, work };
}
