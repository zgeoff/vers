import type { BuiltRulesFile, LiveVersion, ToolCalls } from '@vers/play/contract';
import { buildUpgradedContent } from '@vers/play/tables';
import type { CheckAnswer, Content } from '@vers/workshop-contract';

type AddAnswer = Awaited<ReturnType<ToolCalls['addVersion']>>;

export interface ReleaseParts {
  readonly rulesFile: BuiltRulesFile;
  readonly readLive: () => Promise<LiveVersion>;
  readonly pullLiveContent: () => Promise<Content>;
  readonly checkContent: (content: Content) => Promise<Pick<CheckAnswer, 'failures'>>;
  readonly addVersion: (checkedAgainst: number, rulesFile: BuiltRulesFile) => Promise<AddAnswer>;

  // the game tries a file again by itself, 1 to 10 seconds after the replay service gave no answer
  readonly waitForRetry: () => Promise<void>;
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

    if (answer.kind === 'not-checked') {
      await parts.waitForRetry();
    }

    const next = await checkRelease(parts);

    last = attempt + 1 < MOST_TRIES || next.kind !== 'passed' ? next : answer;
  }

  return last;
}

export async function checkRelease(
  parts: Pick<ReleaseParts, 'checkContent' | 'pullLiveContent' | 'readLive' | 'rulesFile'>,
): Promise<Checked> {
  const live = await parts.readLive();

  if (live.fileHash === parts.rulesFile.hash) {
    return { kind: 'is-live', live };
  }

  const content = await parts.pullLiveContent();

  // the game migrates its content once the new image starts, after the check before the deploy
  const report = await parts.checkContent(buildUpgradedContent(content));

  return report.failures.length > 0
    ? { kind: 'content-fails', failures: report.failures }
    : { kind: 'passed', live };
}
