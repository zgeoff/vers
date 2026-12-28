import { openBunEngine } from '@vers/sqlite-bun';

export function seedAvatars(file: string) {
  const engine = openBunEngine(file);

  try {
    engine.all(
      `INSERT INTO play_avatars
      (id, account_id, name, way, request_id, map_seed, created_at_ms, deleted_at_ms, xp, level, link_count)
      VALUES ('a','ada','A','trade','one',1,0,NULL,0,1,0),
             ('b','ada','B','trade','two',2,0,1,0,1,0)`,
      [],
    );
  } finally {
    engine.close();
  }
}
