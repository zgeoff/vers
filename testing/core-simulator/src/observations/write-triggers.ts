import type { Engine } from '@vers/sqlite';

// Makes the game's file note each change that a rule checks, in the same transaction as the change. A
// table that is kept outlives the process, so another one can read it.
export function writeTriggers(engine: Pick<Engine, 'all'>, table: 'kept' | 'temporary') {
  const all = engine.all;
  const create = table === 'kept' ? 'CREATE TABLE IF NOT EXISTS' : 'CREATE TEMP TABLE';

  all(`${create} observed (kind, avatar, history, id, value)`, []);

  for (const source of ['play_entries', 'play_steps']) {
    all(
      `CREATE TEMP TRIGGER observe_${source} AFTER INSERT ON main.${source}
       BEGIN
         INSERT INTO observed(kind, history, id, value)
         VALUES ('link', NEW.history_id, NEW.id,
           (SELECT a.history_id FROM play_histories h JOIN play_avatars a ON a.id = h.avatar_id
             WHERE h.id = NEW.history_id AND h.ended_at_ms IS NULL));
       END`,
      [],
    );
  }

  all(
    `CREATE TEMP TRIGGER observe_payment AFTER UPDATE OF settled_entry_id ON main.play_avatars
       WHEN NEW.settled_entry_id IS NOT NULL
       BEGIN
         INSERT INTO observed(kind, history, avatar, id, value)
         VALUES ('paid',(SELECT role FROM play_entries WHERE id=NEW.settled_entry_id), NEW.id, NEW.settled_entry_id, NEW.xp);
       END`,
    [],
  );

  all(
    `CREATE TEMP TRIGGER observe_node AFTER INSERT ON main.play_records
       WHEN NEW.kind='node'
       BEGIN
         INSERT INTO observed(kind,avatar,id,value)
         VALUES ('node', NEW.avatar_id, NEW.id, NEW.value_json);
       END`,
    [],
  );

  all(
    `CREATE TEMP TRIGGER observe_report AFTER INSERT ON main.reports_play
       BEGIN
         INSERT INTO observed(kind, avatar, id, value)
         VALUES ('report', NEW.avatar_id, NEW.number, NEW.report);
       END`,
    [],
  );
}
