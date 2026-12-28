// A 'request' put fails after it is issued. A 'value' put throws as it is issued.
export type PutFault = 'request' | 'value';

export type Check =
  | { readonly matcher: 'toMatchObject'; readonly actual: unknown; readonly expected: object }
  | {
      readonly matcher: 'toBe' | 'toBeDifferent' | 'toBeNull' | 'toBeUndefined' | 'toStrictEqual';
      readonly actual: unknown;
      readonly expected: unknown;
    };

export type Contents = Readonly<Record<string, ReadonlyArray<unknown>>>;

export interface FailedSave {
  readonly before: Contents;
  readonly answer: string;
  readonly after: Contents;
}

export interface HeldSave {
  readonly before: Contents;
  readonly uncommitted: ReadonlyArray<unknown>;
}

export interface ClosedStore {
  readonly closed: ReadonlyArray<string>;
  readonly answer: string;
  readonly later: string;
  readonly read: string | null;
}

export interface LostOpen {
  readonly failure: string | null;
  readonly opens: number;
  readonly closed: ReadonlyArray<string>;
}

export interface Upgrade extends ClosedStore {
  readonly reopened: string | null;
  readonly contents: Contents;
}

export interface AbortedRead {
  readonly failure: string | null;
  readonly unhandled: ReadonlyArray<string>;
  readonly signInNumber: number | undefined;
}
