import type { PlayTable } from './types';

// of the one row that a table of this install holds
export const ONLY_KEY = 'now';

export const TABLES: ReadonlyArray<PlayTable> = [
  'account',
  'avatar',
  'content',
  'fact',
  'link',
  'meta',
  'notice',
  'place',
  'record',
  'step',
];
