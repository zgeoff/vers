import type { BuiltRulesFile, LiveVersion, ToolCalls } from '@vers/play/contract';
import type { CheckAnswer } from '@vers/workshop-contract';

type AddAnswer = Awaited<ReturnType<ToolCalls['addVersion']>>;

export interface ReleaseParts {
  readonly rulesFile: BuiltRulesFile;
  readonly readLive: () => Promise<LiveVersion>;

  // plays the content that is live with the rules of this release
  readonly checkLiveContent: () => Promise<Pick<CheckAnswer, 'failures'>>;
  readonly addVersion: (checkedAgainst: number, rulesFile: BuiltRulesFile) => Promise<AddAnswer>;
}

type Checked =
  | { readonly kind: 'content-fails'; readonly failures: CheckAnswer['failures'] }
  | { readonly kind: 'is-live'; readonly live: LiveVersion }
  | { readonly kind: 'passed'; readonly live: LiveVersion };

const MOST_TRIES = 5;

export async function releaseRules(parts: ReleaseParts): Promise<AddAnswer | Checked> {
  let last: AddAnswer | Checked = await checkRelease(parts);

  for (let attempt = 0; attempt < MOST_TRIES && last.kind === 'passed'; attempt++) {
    const answer = await parts.addVersion(last.live.number, parts.rulesFile);

    // someone published content after the check, or the replay service gave the game no answer
    if (answer.kind !== 'stale' && answer.kind !== 'not-checked') {
      return answer;
    }

    last = attempt + 1 < MOST_TRIES ? await checkRelease(parts) : answer;
  }

  return last;
}

export async function checkRelease(
  parts: Pick<ReleaseParts, 'checkLiveContent' | 'readLive' | 'rulesFile'>,
): Promise<Checked> {
  const live = await parts.readLive();

  if (live.fileHash === parts.rulesFile.hash) {
    return { kind: 'is-live', live };
  }

  const report = await parts.checkLiveContent();

  return report.failures.length > 0
    ? { kind: 'content-fails', failures: report.failures }
    : { kind: 'passed', live };
}
