import { expect, onTestFinished, test } from 'bun:test';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import invariant from 'tiny-invariant';
import { createPlayReports } from '../reports/create-play-reports';
import { createVersionStore } from '../versions/create-version-store';
import { gameShape } from './index';

function setupTest(migrated = 9) {
  const engine = openBunEngine(':memory:');

  onTestFinished(engine.close);
  openFile(engine, { ...gameShape, migrations: gameShape.migrations.slice(0, migrated) });

  const tables = engine
    .all(
      "SELECT name FROM sqlite_master WHERE type = 'table' AND name GLOB '*_*' ORDER BY name",
      [],
    )
    .flatMap((row) =>
      /^(?:ledger|play|reports)_/u.test(String(row['name'])) ? [String(row['name'])] : [],
    );

  return {
    tables,
    all: engine.all,
    wipe: () => openFile(engine, gameShape),
    countRows: (table: string) => engine.all(`SELECT * FROM ${table}`, []).length,

    // one row in every table, as a game with play in it holds
    writeRows() {
      for (const sql of [
        "INSERT INTO play_rules_files VALUES ('hash', 'source')",
        `INSERT INTO play_contents VALUES ('1', '{"gear":{"slots":[],"startingWeapon":[]}}')`,
        "INSERT INTO play_rules_versions VALUES (1, 'hash', '1', 1, 3, 10, NULL)",
        `INSERT INTO play_avatars VALUES ('sage', 'ada', 'Sage', 'trade', 'request', 7, 10, NULL,
          900, 5, 'history', 'step', 'entry', 'entry', 3, 'entry', '{}', '{}', 20, 21, 22, '{}', 19,
          'entry')`,
        "INSERT INTO play_rights VALUES ('sage', 'right', 'history', 'sword', 'hash', '{}', NULL)",
        `INSERT INTO play_writers (account_id, device_id, sign_in_number, issued_number,
          time_left_ms, time_left_at_ms, time_rate, restored_to_ms, unpaid_bytes, restore_answered)
          VALUES ('ada', 'phone', 4, 5, 100, 11, 1, 12, 300, 1)`,
        "INSERT INTO play_histories VALUES ('history', 'sage', 10, NULL, NULL, NULL)",
        `INSERT INTO play_entries (id, avatar_id, history_id, position, landed_at_ms, role, version)
          VALUES ('entry', 'sage', 'history', 1, 10, 'opens', 1)`,
        `INSERT INTO play_steps (history_id, id, open_entry_id, position, at_ms, result)
          VALUES ('history', 'step', 'entry', 2, 5, 'result')`,
        "INSERT INTO play_records VALUES ('sage', 'node', '0_0', '{}')",
        "INSERT INTO play_revealed_nodes VALUES ('sage', '0_0', 'seed', 9)",
        "INSERT INTO ledger_avatars VALUES ('sage', 'trade', 3, NULL)",
        "INSERT INTO ledger_items VALUES ('sword', '{}', 'sage')",
        "INSERT INTO ledger_balances VALUES ('sage', 'gold', 50, 'grant')",
        "INSERT INTO ledger_holds VALUES ('market', 'sale', 'sword', 'sage', '{}', NULL)",
        "INSERT INTO ledger_batches VALUES ('shop', 'key', '[]', '[]', '[]', 10)",
        "INSERT INTO ledger_faucets VALUES ('shop', 'gold', 1, 50)",
        "INSERT INTO reports_play VALUES (1, 'sage', 1, '{}', 10)",
        "INSERT INTO reports_heads VALUES ('sage', 1, 10)",
      ]) {
        engine.all(sql, []);
      }
    },
  };
}

test.each([
  ['before gear', 9],
  ['before a device kept rights', 10],
  ['before the content named the slots', 11],
  ['before the content titled its stats', 12],
  ['before a hit had a range', 13],
])(
  'it empties a save from %s, and keeps the versions, the avatars and the sign-ins',
  (_, migrated) => {
    const ctx = setupTest(migrated);

    ctx.writeRows();

    const filled = ctx.tables.filter((table) => ctx.countRows(table) > 0);

    ctx.wipe();

    const kept = ctx.tables.filter((table) => ctx.countRows(table) > 0);

    expect(filled).toStrictEqual(ctx.tables);

    expect(kept).toStrictEqual([
      'ledger_avatars',
      'play_avatars',
      'play_contents',
      'play_reward_generation',
      'play_rules_files',
      'play_rules_versions',
      'play_writers',
    ]);
  },
);

test('it keeps who each avatar is, at level 1 with no XP and no history', () => {
  const ctx = setupTest();

  ctx.writeRows();
  ctx.wipe();

  expect(ctx.all('SELECT * FROM play_avatars', [])).toStrictEqual([
    {
      id: 'sage',
      account_id: 'ada',
      name: 'Sage',
      way: 'trade',
      request_id: 'request',
      map_seed: 7,
      created_at_ms: 10,
      deleted_at_ms: null,
      xp: 0,
      level: 1,
      history_id: null,
      tip_id: null,
      tip_entry_id: null,
      open_entry_id: null,
      link_count: 0,
      settled_entry_id: null,
      settled_core_json: null,
      plan_json: null,
      last_link_at_ms: null,
      held_at_ms: null,
      hold_ended_at_ms: null,
      hold_json: null,
      hold_started_at_ms: null,
      settled_open_entry_id: null,
    },
  ]);
});

test('it moves the slots of the published content into titled slots, as the content that the next version is made from', () => {
  const ctx = setupTest(11);

  ctx.writeRows();

  ctx.all("INSERT INTO play_contents VALUES ('11', ?)", [
    JSON.stringify({
      contentVersion: '11',
      items: 'kept',
      gear: {
        slots: [
          { class: 'body-armour', slot: 'body-armour' },
          { class: 'sword', slot: 'weapon' },
          { class: 'axe', slot: 'weapon' },
        ],
        startingWeapon: [{ stat: 'fight/damage', amount: 1000 }],
        skills: [{ id: 'weapon', title: 'Swing', damageMilli: 14_000, attackMs: 1250 }],
      },
    }),
  ]);

  ctx.all("UPDATE play_rules_versions SET content_version = '11'", []);

  const opened = ctx.wipe();

  invariant(opened.kind === 'opened');

  const store = createVersionStore(opened.file, 3);
  const content: unknown = store.readNewestContent();

  expect(content).toStrictEqual({
    contentVersion: '12',
    items: 'kept',
    gear: {
      slots: [
        {
          id: 'weapon',
          title: 'Weapon',
          takes: ['sword', 'axe'],
          emptyLines: [{ stat: 'fight/damage', amount: 1000 }],
        },
        { id: 'body-armour', title: 'Body armour', takes: ['body-armour'], emptyLines: [] },
      ],
      skills: [{ id: 'weapon', title: 'Swing', damageMilli: 14_000, attackMs: 1250 }],
    },
  });
});

test('it leaves each account signed in on its device, and each economy as it was', () => {
  const ctx = setupTest();

  ctx.writeRows();
  ctx.wipe();

  const writers = ctx.all('SELECT * FROM play_writers', []);
  const economies = ctx.all('SELECT * FROM ledger_avatars', []);

  expect(writers).toStrictEqual([
    {
      account_id: 'ada',
      device_id: 'phone',
      sign_in_number: 4,
      issued_number: 5,
      time_left_ms: 100,
      time_left_at_ms: 11,
      time_rate: 1,
      restored_to_ms: null,
      unpaid_bytes: 0,
      restore_answered: 0,
    },
  ]);

  expect(economies).toStrictEqual([
    { avatar_id: 'sage', economy: 'trade', change_number: 3, ended_at_ms: null },
  ]);
});

test('it numbers the reports from 1 again, so that a reader can start at the first', async () => {
  const ctx = setupTest();

  ctx.writeRows();

  const opened = ctx.wipe();

  invariant(opened.kind === 'opened');

  const reports = createPlayReports(opened.file);

  opened.file.run<undefined>((tx) => {
    reports.append(
      tx,
      {
        entry: { role: 'closes', avatarID: 'sage', deviceAtMs: 1 },
        landedAtMs: 20,
        figures: [],
        worn: [],
        account: { economy: 'trade' },
        core: { xp: 5 },
      },
      20,
    );
  });

  const page = await reports.readReports(0, 500);

  expect(page).toMatchObject({ reports: [{ avatarID: 'sage', number: 1 }], last: 1 });
});
