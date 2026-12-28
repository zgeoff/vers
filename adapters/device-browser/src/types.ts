import type { PlayRow } from '@vers/device/storage';

export type PlayTable = PlayRow['table'];

export type PlaySchema = Record<PlayTable, { readonly key: IDBValidKey; readonly value: PlayRow }>;
