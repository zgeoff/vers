import type { Migration } from '@vers/sqlite';
import { wipeRows } from './wipe-rows';

export const wipeForGroups: Migration = { number: 10, name: 'wipe-10', up: wipeRows };
