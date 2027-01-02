import { featuresShape } from '@vers/feature/tables';
import { gameShape } from '@vers/play/tables';
import type { Engine } from '@vers/sqlite';
import { startFile } from '../files/start-file';
import { saveShape } from '../tables';
import type { SaveFolder, SavedName } from './types';

// What each file of a save is made of when this app makes it. It writes the files into the folder,
// so call it before the loaded ones take their place.
export function readOwnSchemas(files: SaveFolder['files']): Readonly<Record<SavedName, string>> {
  const readNew = (shape: Parameters<typeof startFile>[1]) => {
    startFile(files, shape).close();

    const engine = files.open(shape.name);
    const schema = readSchema(engine);

    engine.close();

    return schema;
  };

  return {
    'features.db': readNew(featuresShape),
    'game.db': readNew(gameShape),
    'save.db': readNew(saveShape),
  };
}

// every table, index, view and trigger of a file, each as the SQL that made it
export function readSchema(engine: Engine): string {
  return JSON.stringify(
    engine.all('SELECT type, name, tbl_name, sql FROM sqlite_schema ORDER BY type, name', []),
  );
}
