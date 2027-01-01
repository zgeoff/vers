import { expect, test } from 'bun:test';
import { play } from '../storage/play';
import { createGearScenario } from './create-gear-scenario';
import { seedSettledPlay } from './seed-settled-play';

test('it settles every entry with the build it is given', () => {
  const ctx = createGearScenario();
  const start = ctx.writeEntry({ kind: 'open-stage', role: 'opens', facts: [] });

  ctx.send([start]);

  ctx.file.run((tx) => {
    seedSettledPlay(tx, { avatarID: ctx.avatarID, worn: { weapon: 'sword' }, nowMs: 50 });
  });

  expect({
    avatars: ctx.file.read(
      play.selectFrom('play_avatars').select(['settled_entry_id', 'settled_open_entry_id']),
    ),
    entries: ctx.file.read(play.selectFrom('play_entries').select('settled_at_ms')),
    records: ctx.file.read(play.selectFrom('play_records').select(['kind', 'value_json'])),
  }).toStrictEqual({
    avatars: [{ settled_entry_id: start.entry.id, settled_open_entry_id: start.entry.id }],
    entries: [{ settled_at_ms: 50 }],
    records: [
      { kind: 'build', value_json: '{"shape":6,"worn":{"weapon":"sword"},"skillID":null}' },
    ],
  });
});
