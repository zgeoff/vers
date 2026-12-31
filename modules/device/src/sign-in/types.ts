import type { BaseWrite } from '../types';

export type ServerAvatar =
  | {
      readonly kind: 'opened';
      readonly base: Omit<BaseWrite, 'notices'> & { readonly storedIDs: ReadonlyArray<string> };
      readonly clears: ReadonlyArray<string>;
    }
  | { readonly kind: 'not-your-device'; readonly storedIDs: ReadonlyArray<string> }
  | { readonly kind: 'not-found' }
  | { readonly kind: 'no-answer' };
