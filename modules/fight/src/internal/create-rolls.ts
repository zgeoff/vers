import { buildFightRoll, createRNG } from '@vers/rolls';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { FightEvent } from '../types';
import type { Work } from './types';

export function createRolls(seed: string, work: Work) {
  const sequences = new Map<string, ReturnType<typeof createRNG>>();

  const roll = (sourceID: string, effectID: string, event: FightEvent, rollName: string) => {
    invariant(/^[A-Za-z0-9_-]+$/u.test(rollName), 'Invalid roll name');

    const [skillID, targetID] = match(event)
      .with(
        { kind: 'hit-finished' },
        (notification) =>
          [
            notification.hit.skill,
            notification.hit.by === sourceID ? notification.hit.to : notification.hit.by,
          ] as const,
      )
      .with({ kind: 'skill-used' }, (use) => [use.skill, use.by] as const)
      .with(
        { kind: 'died' },
        (death) => ['none', death.who === sourceID ? death.by : death.who] as const,
      )
      .with({ kind: 'woke' }, { kind: 'enemies-arrived' }, () => ['none', sourceID] as const)
      .exhaustive();

    const key = [sourceID, skillID, effectID, targetID, rollName].join('|');
    let sequence = sequences.get(key);

    if (!sequence) {
      const state = buildFightRoll(seed, {
        sourceID,
        skillID,
        effectID,
        targetID,
        rollName,
      });

      sequence = createRNG(state);

      sequences.set(key, sequence);

      work.sequences++;
    }

    return sequence.getInt(0, 999_999);
  };

  const getState = () => {
    let value = 0n;

    for (const sequence of sequences.values()) {
      value ^= BigInt(`0x${sequence.getState()}`);
    }

    return value.toString(16).padStart(32, '0');
  };

  return { roll, getState };
}
