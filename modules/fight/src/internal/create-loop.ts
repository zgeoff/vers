import { hashStageState } from '@vers/chain';
import invariant from 'tiny-invariant';
import { isDefined } from '../define-effect';
import { createEncounter } from '../encounters/create-encounter';
import type {
  EnemySetup,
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
import type { Booking, Copy, Fighter, Reaction, Work } from './types';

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

  const encounter = createEncounter(input.encounter, maximumMs);
  const everyEnemy = input.encounter.groups.flat();

  // refuse a bad enemy when the stage opens, before anyone waits for it to arrive
  for (const enemy of everyEnemy) {
    buildFighter(enemy, 'enemy', enemy);
  }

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
  let end: StageOutcome['end'] = 'running';
  let cause: StageOutcome['cause'] = null;
  let atUs = 0;
  let groups = 0;

  let latest: ReadonlySet<Fighter> = new Set();

  let enemies: ReadonlyArray<Fighter> = [];
  let fighters: ReadonlyArray<Fighter> = avatars;
  let asking: Booking | null = null;
  let isAskDue = false;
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

  const begin = (setups: ReadonlyArray<EnemySetup>) => {
    const group = groups++;
    const living = enemies.filter((enemy) => isAlive(enemy));

    const added = setups.map((enemy, slot) =>
      buildFighter(enemy, `group-${group}-enemy-${slot}`, enemy),
    );

    for (const enemy of added) {
      join(enemy);
    }

    latest = new Set(added);

    enemies = [...living, ...added];
    fighters = [...avatars, ...enemies];

    send({ kind: 'enemies-arrived', group });

    for (const fighter of living.length > 0 ? added : fighters) {
      if (isAlive(fighter)) {
        bookUse(fighter, 0);
      }
    }

    if (started) {
      record();
      onMoment?.({ kind: 'enemies-arrived', group, atUs });
    }
  };

  const askNext = (limited: boolean) => {
    isAskDue = false;

    const living = enemies.filter((enemy) => isAlive(enemy));
    const next = encounter.pickNext({ atUs, enemiesLiving: living.length });
    const arrivals = next.arrivals;

    if (next.isOver) {
      finish(null);

      return;
    }

    if (limited) {
      finish('event-limit');

      return;
    }

    if (arrivals.length > 0 && atUs === maximumUs) {
      finish('time-limit');

      return;
    }

    next.applyState();

    if (arrivals.length > 0) {
      begin(arrivals);
    }

    if (next.askAgainAtUs !== null) {
      bookAsk(Math.max(atUs, next.askAgainAtUs));
    }
  };

  const bookAsk = (dueUs: number) => {
    if (asking?.atUs === dueUs) {
      return;
    }

    const booking = queue.book(dueUs, 5, () => {
      if (asking === booking) {
        asking = null;
        isAskDue = true;
      }
    });

    asking = booking;
  };

  const send = (event: FightEvent) => {
    pending++;

    queue.book(Math.min(maximumUs, asking?.atUs ?? maximumUs, atUs + 1), 2, () => {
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

    const booking = queue.book(fighter.readyAtUs, 3 + fighter.side, () => {
      if (!isAlive(fighter) || fighter.use !== booking) {
        return;
      }

      const target = (fighter.side === 0 ? enemies : avatars).find((foe) => isAlive(foe));

      if (!target) {
        return;
      }

      bookUse(fighter, (index + 1) % fighter.skills.length);

      const by = fighter.id;
      const to = target.id;
      const rolledMilli = rolls.rollDamage({ by, to }, skill);

      const hit = {
        id: ++hitID,
        by,
        to,
        skill: skill.id,
        damageMilli: Math.max(0, rolledMilli + (fighter.stats.get('fight/damage') ?? 0)),
      };

      onMoment?.({ kind: 'skill-used', by, skill: skill.id, atUs });
      send({ kind: 'skill-used', by, skill: skill.id });
      damage(target, by, hit.damageMilli, hit);
    });

    fighter.use = booking;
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
      isAskDue = true;

      if (target.side === 1) {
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
      groups,
      life: avatars.map((avatar) => avatar.lifeMilli),
      rng: rolls.getState(),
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

    if (!limited && (pending > 0 || !isAskDue)) {
      return;
    }

    if (!avatars.some((avatar) => isAlive(avatar))) {
      finish('death');
    } else if (isAskDue) {
      askNext(limited);
    } else {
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

      if (groups > 0) {
        onMoment?.({ kind: 'enemies-arrived', group: 0, atUs });
      }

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

  askNext(false);

  queue.book(maximumUs, 6, () => {
    finish('time-limit');
  });

  const stage: Stage = {
    advance,
    readOutcome: () => ({
      end,
      cause,
      atMs: toMs(atUs),
      total: tally.read(),
    }),
    readSnapshot: () => {
      const total = tally.read();
      const killed = total.drops.reduce((sum, drop) => sum + drop.count, 0);

      return {
        atMs: toMs(atUs),
        encounter: {
          progress: encounter.formatProgress({
            atUs,
            enemiesLiving: enemies.filter((enemy) => isAlive(enemy)).length,
          }),
          enemiesLeft: everyEnemy.length - killed,
          win: end === 'won' ? encounter.formatWin() : null,
        },
        total,
        fighters: fighters
          .filter((fighter) => fighter.side === 0 || isAlive(fighter) || latest.has(fighter))
          .map((fighter) => buildSnapshot(fighter, atUs, end === 'running')),
      };
    },
  };

  return { stage, work };
}

function isAlive(fighter: Fighter) {
  return fighter.lifeMilli > 0;
}
