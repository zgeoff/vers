import { isDeepStrictEqual } from 'node:util';
import type { CreateStage, FightEffect, FighterSetup, StageInput } from '@vers/fight';
import type { EffectExamples, Fault } from './types';

export function checkEffectExamples(
  groups: ReadonlyArray<EffectExamples>,
  createStage: CreateStage,
): Array<Fault> {
  const effects = groups.map((group) => group.effect);
  const orders = buildOrders(effects);
  const faults: Array<Fault> = [];

  const play = (list: ReadonlyArray<FightEffect>, input: StageInput) => {
    const stage = createStage(list, input);
    const steps = stage.advance(input.maximumMs);

    return { steps, outcome: stage.readOutcome(), snapshot: stage.readSnapshot() };
  };

  for (const group of groups) {
    const effect = group.effect;
    const without = effects.filter((other) => other.id !== effect.id);

    const unused = new Set(effect.stats);

    let needed = false;

    for (const example of group.examples) {
      const original = play(effects, example.input);

      const differs = (result: ReturnType<typeof play>) =>
        result.outcome.end !== original.outcome.end ||
        result.outcome.atMs !== original.outcome.atMs;

      if (differs(play(without, example.input))) {
        needed = true;
      }

      for (const stat of unused) {
        if (differs(play(effects, zeroStat(example.input, stat)))) {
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
  if (effects.length > 4) {
    return [effects.toReversed(), [...effects.slice(1), ...effects.slice(0, 1)]];
  }

  if (effects.length < 2) {
    return [effects];
  }

  const orders: Array<Array<FightEffect>> = [];

  for (const [index, effect] of effects.entries()) {
    for (const order of buildOrders(effects.toSpliced(index, 1))) {
      orders.push([effect, ...order]);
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
    encounter: { waves: input.encounter.waves.map((wave) => wave.map((enemy) => zero(enemy))) },
  };
}
