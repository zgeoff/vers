import type { Migration } from '@vers/sqlite';
import { wipeRows } from './wipe-rows';

export const wipeForTitles: Migration = { number: 8, name: 'wipe-8', up: wipeRows };
