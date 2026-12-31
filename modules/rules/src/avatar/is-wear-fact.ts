import type { SentFact, WearFact } from './types';

// only the form of each stat, because a rules file of another version can know other stats
export function isWearFact(fact: SentFact): fact is WearFact {
  return (
    fact.kind === 'wear' &&
    fact.lines.every((line) => /^[a-zA-Z0-9_-]+\/[a-zA-Z0-9_-]+$/u.test(line.stat))
  );
}
