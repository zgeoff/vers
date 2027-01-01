import type { Migration } from '@vers/sqlite';
import { wipeRows } from './wipe-rows';

export const wipeForSlots: Migration = { number: 7, name: 'wipe-7', up: wipeRows };
