import { isDeepStrictEqual } from 'node:util';
import type { CreateStage, FightEffect, FightMoment, FighterSetup, StageInput } from '@vers/fight';
import { match } from 'ts-pattern';
import type { EffectExamples, Fault } from './types';

export function checkEffectExamples(
  groups: ReadonlyArray<EffectExamples>,
  createStage: CreateStage,
): Array<Fault> {
  const effects = groups.map((group) => group.effect);
  const orders = buildOrders(effects);
  const faults: Array<Fault> = [];

  const play = (list: ReadonlyArray<FightEffect>, input: StageInput) => {
    const moments: Array<FightMoment> = [];

    const stage = createStage(list, input, {
      onMoment: (moment) => {
        moments.push(moment);
      },
    });

    const steps = stage.advance(input.maximumMs);

    return { moments, steps, outcome: stage.readOutcome(), snapshot: stage.readSnapshot() };
  };

  for (const group of groups) {
    const effect = group.effect;
    const without = effects.filter((other) => other.id !== effect.id);

    const unused = new Set(effect.stats);

    let needed = false;

    for (const example of group.examples) {
      const original = play(effects, example.input);

      const differs = (list: ReadonlyArray<FightEffect>, input: StageInput) => {
        const stage = createStage(list, input);

        stage.advance(input.maximumMs);

        const outcome = stage.readOutcome();

        return outcome.end !== original.outcome.end || outcome.atMs !== original.outcome.atMs;
      };

      if (differs(without, example.input)) {
        needed = true;
      }

      for (const stat of unused) {
        if (differs(effects, zeroStat(example.input, stat))) {
          unused.delete(stat);
        }
      }

      if (orders.some((order) => !isDeepStrictEqual(original, play(order, example.input)))) {
        faults.push({
          check: 11,
          message: `${effect.id} example "${example.name}" changed when the effects were shuffled. Sort by effect ID.`,
        });
      }
    }

    if (!needed) {
      faults.push({
        check: 10,
        message: `${effect.id} needs an example whose end or length changes without it.`,
      });
    }

    for (const stat of unused) {
      faults.push({
        check: 10,
        message: `${effect.id} needs an example whose end or length changes with ${stat} at zero.`,
      });
    }
  }

  return faults;
}

function buildOrders(effects: Array<FightEffect>): Array<Array<FightEffect>> {
  const fourth = effects.at(3);

  if (effects.length === 4 && fourth) {
    return buildOrders(effects.slice(0, 3)).flatMap((order) =>
      [0, 1, 2, 3].map((index) => order.toSpliced(index, 0, fourth)),
    );
  }

  const orders = [effects];

  for (const [index, effect] of effects.entries()) {
    const next = effects[index + 1];

    if (next) {
      orders.push(effects.toSpliced(index, 2, next, effect));
    }
  }

  if (effects.length >= 3) {
    orders.push(
      effects.toReversed(),
      [...effects.slice(1), ...effects.slice(0, 1)],
      [...effects.slice(-1), ...effects.slice(0, -1)],
    );
  }

  if (effects.length > 4) {
    let seed = 42;

    for (let sample = 0; sample < 8; sample++) {
      const ranked = [];

      for (const effect of effects) {
        seed = (seed * 48_271) % 2_147_483_647;

        ranked.push({ effect, rank: seed });
      }

      orders.push(
        ranked.toSorted((left, right) => left.rank - right.rank).map((entry) => entry.effect),
      );
    }
  }

  return orders;
}

function zeroStat(input: StageInput, stat: string): StageInput {
  const zero = <Setup extends FighterSetup>(setup: Setup) => ({
    ...setup,
    lines: setup.lines.map((line) => (line.stat === stat ? { stat: line.stat, amount: 0 } : line)),
  });

  return {
    ...input,
    avatars: input.avatars.map((avatar) => ({
      build: zero(avatar.build),
      condition: avatar.condition,
    })),
    encounter: match(input.encounter)
      .with({ kind: 'waves' }, (encounter) => ({
        ...encounter,
        waves: encounter.waves.map((wave) => wave.map((enemy) => zero(enemy))),
      }))
      .with({ kind: 'arrivals' }, (encounter) => ({
        ...encounter,
        enemies: encounter.enemies.map((enemy) => zero(enemy)),
      }))
      .exhaustive(),
  };
}
