import type { Migration } from '@vers/sqlite';
import { wipeRows } from './wipe-rows';

export const wipeForStages: Migration = { number: 13, name: 'wipe-12', up: wipeRows };
