import type { openBunEngine } from '@vers/sqlite-bun';

type Engine = ReturnType<typeof openBunEngine>;

export function observeGameWrites(engine: Engine, record: (rows: ReadonlyArray<unknown>) => void) {
  const all = engine.all;

  all('CREATE TEMP TABLE observed (kind, avatar, history, id, value)', []);

  for (const table of ['play_entries', 'play_steps']) {
    all(
      `CREATE TEMP TRIGGER observe_${table} AFTER INSERT ON main.${table}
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

  return () => {
    const rows = all('SELECT * FROM observed ORDER BY rowid', []);

    if (rows.length > 0) {
      all('DELETE FROM observed', []);
      record(rows);
    }
  };
}
