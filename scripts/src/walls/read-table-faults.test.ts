import { expect, test } from 'bun:test';
import { gameShape } from '@vers/game-tables';
import { readTableFaults } from './read-table-faults';

test('it checks migrated names in SQLite and leaves process alone', () => {
  const faults = readTableFaults({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'play-planted',
        up: (all) => {
          all('CREATE TABLE wrong(id TEXT) STRICT', []);
          all('CREATE TABLE sqliteX(id TEXT) STRICT', []);
          all('CREATE TABLE ledger_wrong(id TEXT) STRICT', []);
          all('CREATE TABLE play_right(id TEXT) STRICT', []);
        },
      },
      {
        number: 2,
        name: 'reports-planted',
        up: (all) => {
          all('CREATE TABLE reports_events(id TEXT) STRICT', []);
        },
      },
    ],
  });

  expect(faults).toStrictEqual(['wrong', 'sqliteX', 'ledger_wrong']);
});

test('it attributes a recreated table to the replacing migration', () => {
  const faults = readTableFaults({
    ...gameShape,
    migrations: [
      {
        number: 1,
        name: 'ledger-create',
        up: (all) => {
          all('CREATE TABLE ledger_rows(id TEXT) STRICT', []);
        },
      },
      {
        number: 2,
        name: 'play-replace',
        up: (all) => {
          all('DROP TABLE ledger_rows', []);
          all('CREATE TABLE ledger_rows(id INTEGER) STRICT', []);
        },
      },
    ],
  });

  expect(faults).toStrictEqual(['ledger_rows']);
});

test('it refuses a migration that returns a promise through the instrumentation', () => {
  const migration = { number: 1, name: 'play-test', up: (): unknown => Promise.resolve() };

  expect(() =>
    readTableFaults({
      ...gameShape,
      migrations: [migration],
    }),
  ).toThrow('synchronously');
});
