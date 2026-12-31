import type { Migration } from '@vers/sqlite';
import { wipeRows } from './wipe-rows';

export const wipeForGear: Migration = { number: 4, name: 'wipe-5', up: wipeRows };
