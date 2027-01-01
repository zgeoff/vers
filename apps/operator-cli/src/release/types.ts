import type { Failure, PublishedContent } from '@vers/play/content-check';
import type { BuiltRulesFile, LiveVersion, ToolCalls } from '@vers/play/contract';

export type AddAnswer = Awaited<ReturnType<ToolCalls['addVersion']>>;

export interface ReleaseParts {
  readonly rulesFile: BuiltRulesFile;
  readonly readLive: () => Promise<LiveVersion>;
  readonly readPublished: (liveVersion: string) => Promise<PublishedContent>;
  readonly checkContent: (published: PublishedContent, content: object) => ReadonlyArray<Failure>;
  readonly addVersion: (checkedAgainst: number, rulesFile: BuiltRulesFile) => Promise<AddAnswer>;

  // the game tries a file again by itself, 1 to 10 seconds after the replay service gave no answer
  readonly waitForRetry: () => Promise<void>;
}

export type Checked =
  | { readonly kind: 'content-fails'; readonly failures: ReadonlyArray<Failure> }
  | { readonly kind: 'is-live'; readonly live: LiveVersion }
  | { readonly kind: 'passed'; readonly live: LiveVersion };
