import type { Migration } from '@vers/sqlite';
import { wipeRows } from './wipe-rows';

export const wipeForEffects: Migration = { number: 11, name: 'wipe-11', up: wipeRows };
