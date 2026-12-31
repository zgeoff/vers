import type { Migration } from '@vers/sqlite';
import { wipeRows } from './wipe-rows';

export const wipeAvatars: Migration = { number: 3, name: 'wipe-4', up: wipeRows };
