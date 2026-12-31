import type { Migration } from '@vers/sqlite';
import { wipeRows } from './wipe-rows';

export const wipeForRights: Migration = { number: 5, name: 'wipe-6', up: wipeRows };
