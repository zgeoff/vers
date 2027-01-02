import { featuresShape } from '@vers/feature/tables';
import type { FeatureTables } from '@vers/feature/tables';
import type { RulesSource } from '@vers/play/contract';
import { writeOwnRulesFile } from '@vers/play/copy';
import { gameShape } from '@vers/play/tables';
import type { PlayTables } from '@vers/play/tables';
import { createQueries, openFile } from '@vers/sqlite';
import type { FileShape, SQLiteFile } from '@vers/sqlite';
import { saveShape } from '../tables';
import type { SaveTables } from '../tables/save.generated';
import { readSchema } from './read-own-schemas';
import type { readOwnSchemas } from './read-own-schemas';
import type { SaveFolder } from './types';

type Checked =
  | { readonly kind: 'checked' }
  | { readonly kind: 'refused'; readonly why: 'cannot-open' | 'damaged' | 'newer' };

interface SaveChecks {
  readonly schemas: ReturnType<typeof readOwnSchemas>;
  readonly rulesFile: RulesSource;
}

// Opens each file of a save that came from elsewhere, and checks that they belong together. The
// rules are code, so only the app's own stay.
export function checkSave(files: SaveFolder['files'], checks: SaveChecks): Checked {
  const saved = openChecked(files, saveShape, checks.schemas['save.db']);

  if (saved.kind === 'refused') {
    return saved;
  }

  const played = openChecked(files, gameShape, checks.schemas['game.db']);

  if (played.kind === 'refused') {
    return played;
  }

  const featured = openChecked(files, featuresShape, checks.schemas['features.db']);

  if (featured.kind === 'refused') {
    return featured;
  }

  if (!hasOneAccount(saved.file, played.file, featured.file)) {
    return { kind: 'refused', why: 'cannot-open' };
  }

  writeOwnRulesFile(played.file, checks.rulesFile);

  for (const opened of [saved, played, featured]) {
    opened.file.close();
  }

  return { kind: 'checked' };
}

function openChecked(files: SaveFolder['files'], shape: FileShape, ownSchema: string) {
  const engine = files.open(shape.name);

  // an index that disagrees with its table could hide a row from the change below
  const [found] = engine.all('PRAGMA integrity_check(1)', []);

  if (found?.['integrity_check'] !== 'ok') {
    return { kind: 'refused', why: 'damaged' } as const;
  }

  const opened = openFile(engine, shape);

  if (opened.kind !== 'opened') {
    return { kind: 'refused', why: opened.kind === 'newer' ? 'newer' : 'cannot-open' } as const;
  }

  // a trigger of a stranger's could put its own code back into the rules
  return readSchema(engine) === ownSchema ? opened : ({ kind: 'refused', why: 'damaged' } as const);
}

const save = createQueries<SaveTables>();
const game = createQueries<PlayTables>();
const features = createQueries<FeatureTables>();

// the features name only avatars, so those have to be the game's
function hasOneAccount(saved: SQLiteFile, played: SQLiteFile, featured: SQLiteFile): boolean {
  const [identity] = saved.read(save.selectFrom('save_identity').select('account_id'));
  const avatars = played.read(game.selectFrom('play_avatars').select(['id', 'account_id']));
  const writers = played.read(game.selectFrom('play_writers').select('account_id'));

  const own = new Set(avatars.map((avatar) => avatar.id));

  const rows = [
    ...featured.read(features.selectFrom('feature_rows').select('avatar_id').distinct()),
    ...featured.read(features.selectFrom('feature_numbers').select('avatar_id').distinct()),
  ];

  return (
    identity !== undefined &&
    [...avatars, ...writers].every((row) => row.account_id === identity.account_id) &&
    rows.every((row) => own.has(row.avatar_id))
  );
}
