import type { PlayEngine } from './types';

// The tables of play.db. Each row's ID is a group and a place in it, and SQLite sorts numbers
// before text, as the store asks.
export const playShape = {
  name: 'play.db',
  applicationID: 0x76670005,
  migrations: [
    {
      number: 1,
      name: 'device-rows',
      up: (all: PlayEngine['all']) => {
        all(
          `CREATE TABLE device_rows(
            kind TEXT NOT NULL,
            owner TEXT NOT NULL,
            place ANY NOT NULL,
            value TEXT NOT NULL,
            PRIMARY KEY(kind, owner, place)
          ) STRICT, WITHOUT ROWID`,
          [],
        );
      },
    },
  ],
  onRestore: null,
} as const;
