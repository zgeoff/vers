import { buildFightRoll, createRNG } from '@vers/rolls';
import invariant from 'tiny-invariant';
import { match } from 'ts-pattern';
import type { FightEvent, Hit, Skill } from '../types';
import type { Work } from './types';

type RollParts = Parameters<typeof buildFightRoll>[1];

export function createRolls(seed: string, work: Work) {
  const sequences = new Map<string, ReturnType<typeof createRNG>>();

  const openSequence = (parts: RollParts) => {
    const key = [
      parts.sourceID,
      parts.skillID,
      parts.effectID,
      parts.targetID,
      parts.rollName,
    ].join('|');

    const open = sequences.get(key);

    if (open) {
      return open;
    }

    const sequence = createRNG(buildFightRoll(seed, parts));

    sequences.set(key, sequence);

    work.sequences++;

    return sequence;
  };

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

    return openSequence({ sourceID, skillID, effectID, targetID, rollName }).getInt(0, 999_999);
  };

  const rollDamage = (use: Pick<Hit, 'by' | 'to'>, skill: Skill) =>
    openSequence({
      sourceID: use.by,
      skillID: skill.id,
      effectID: 'none',
      targetID: use.to,
      rollName: 'damage',
    }).getInt(skill.leastMilli, skill.mostMilli);

  const getState = () => {
    let value = 0n;

    for (const sequence of sequences.values()) {
      value ^= BigInt(`0x${sequence.getState()}`);
    }

    return value.toString(16).padStart(32, '0');
  };

  return { roll, rollDamage, getState };
}
