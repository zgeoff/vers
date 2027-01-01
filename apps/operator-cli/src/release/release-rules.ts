import { checkRelease } from './check-release';
import type { AddAnswer, Checked, ReleaseParts } from './types';

const MOST_TRIES = 5;

export async function releaseRules(parts: ReleaseParts): Promise<AddAnswer | Checked> {
  let last: AddAnswer | Checked = await checkRelease(parts);

  for (let attempt = 0; attempt < MOST_TRIES && last.kind === 'passed'; attempt++) {
    const answer = await parts.addVersion(last.live.number, parts.rulesFile, parts.content);

    // someone published content after the check, or the replay service gave the game no answer
    if (answer.kind !== 'stale' && answer.kind !== 'not-checked') {
      return answer;
    }

    if (answer.kind === 'not-checked') {
      await parts.waitForRetry();
    }

    const next = await checkRelease(parts);

    last = attempt + 1 < MOST_TRIES || next.kind !== 'passed' ? next : answer;
  }

  return last;
}
