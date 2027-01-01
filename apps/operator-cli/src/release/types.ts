import type { Failure, PublishedContent } from '@vers/play/content-check';
import type {
  BuiltRulesFile,
  ContentAnswer,
  ContentInput,
  LiveVersion,
  ToolCalls,
} from '@vers/play/contract';

export type AddAnswer = Awaited<ReturnType<ToolCalls['addVersion']>>;

export interface ReleaseParts {
  readonly rulesFile: BuiltRulesFile;

  // the repo's own, which the next empty game starts from
  readonly content: ContentInput['document'];
  readonly readLive: () => Promise<LiveVersion>;
  readonly readReleasedContent: () => Promise<ContentAnswer>;
  readonly readPublished: (liveVersion: string) => Promise<PublishedContent>;
  readonly checkContent: (published: PublishedContent, content: object) => ReadonlyArray<Failure>;
  readonly addVersion: (
    checkedAgainst: number,
    rulesFile: BuiltRulesFile,
    content: ContentInput['document'],
  ) => Promise<AddAnswer>;

  // the game tries a file again by itself, 1 to 10 seconds after the replay service gave no answer
  readonly waitForRetry: () => Promise<void>;
}

export type Checked =
  | { readonly kind: 'content-fails'; readonly failures: ReadonlyArray<Failure> }
  | { readonly kind: 'is-live'; readonly live: LiveVersion }
  | { readonly kind: 'passed'; readonly live: LiveVersion };
