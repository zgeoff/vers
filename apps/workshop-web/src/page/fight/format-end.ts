import type { ExplainAnswer } from '@vers/workshop-contract';
import { match } from 'ts-pattern';

export function formatEnd(answer: Pick<ExplainAnswer, 'end' | 'lifeLeft' | 'seconds'>): string {
  const time = `${answer.seconds.toFixed(2)} s`;

  return match(answer.end)
    .with(
      'won',
      () =>
        `The avatar wins at ${time} with ${answer.lifeLeft.toLocaleString('en', { maximumFractionDigits: 1 })} life left.`,
    )
    .with('death', () => `The avatar dies at ${time}.`)
    .with('time-limit', () => `The fight reaches its longest time, ${time}, with no winner.`)
    .with('event-limit', () => `The fight reaches its most events at ${time}, with no winner.`)
    .exhaustive();
}
