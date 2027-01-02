import assert from 'node:assert/strict';
import type { Engine } from '@vers/sqlite';

interface SaveEngines {
  readonly findEngine: (service: 'features' | 'game') => Engine;

  // none in a world with no completely offline game
  readonly saveEngine: Engine | undefined;
}

// Writes one file of the offline game to the disk as it is now, while the game plays on.
export function copySaveFile(
  engines: SaveEngines,
  name: 'features.db' | 'game.db' | 'save.db',
  path: string,
): void {
  const service = name === 'game.db' ? 'game' : 'features';
  const engine = name === 'save.db' ? engines.saveEngine : engines.findEngine(service);

  assert.ok(engine);
  engine.all('VACUUM INTO ?', [path]);
}
