import { accountsShape } from '@vers/accounts-tables';
import { featuresShape } from '@vers/features-tables';
import { gameShape } from '@vers/game-tables';
import { saveShape } from '@vers/save-tables';
import { openFile } from '@vers/sqlite';
import type { Engine } from '@vers/sqlite';

export function checkFileShapes(open: (name: string) => Engine) {
  for (const [shape, id] of [
    [gameShape, 0x76670001],
    [accountsShape, 0x76670002],
    [featuresShape, 0x76670003],
    [saveShape, 0x76670004],
  ] as const) {
    const engine = open(shape.name);
    const result = openFile(engine, shape);

    if (result.kind !== 'opened') {
      throw new Error(`${shape.name} ${result.kind}`);
    }

    try {
      if (
        engine.all('PRAGMA application_id', [])[0]?.['application_id'] !== id ||
        engine.all('PRAGMA user_version', [])[0]?.['user_version'] !== shape.migrations.length
      ) {
        throw new Error(`Wrong identity or version for ${shape.name}`);
      }
    } finally {
      result.file.close();
    }
  }
}
