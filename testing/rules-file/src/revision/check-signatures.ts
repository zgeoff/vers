import { collectSignatures } from './collect-signatures';

interface Revision {
  readonly source: string;
  readonly lowestAppNumber: number;
}

export function checkSignatures(previous: Revision, current: Revision) {
  const before = collectSignatures(previous.source);
  const after = collectSignatures(current.source);

  if (!Bun.deepEquals(before, after) && current.lowestAppNumber <= previous.lowestAppNumber) {
    throw new Error('A function of Rules changed, so raise LOWEST_APP_NUMBER and APP_NUMBER');
  }
}
