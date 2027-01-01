import type { Migration } from '@vers/sqlite';
import { wipeRows } from './wipe-rows';

export const wipeForHits: Migration = { number: 9, name: 'wipe-9', up: wipeRows };
