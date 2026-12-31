import type { Migration } from '@vers/sqlite';
import { wipePlay } from './wipe-play';

export const wipeAvatars: Migration = { number: 8, name: 'wipe-4', up: wipePlay };
