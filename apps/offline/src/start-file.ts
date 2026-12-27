import { featuresShape } from '@vers/features-tables';
import { gameShape } from '@vers/game-tables';
import { openFile } from '@vers/sqlite';
import { openBrowserFiles } from '@vers/sqlite-browser';

export async function startFile(service: 'game' | 'features') {
  const files = await openBrowserFiles(`foundation/${service}`);

  const shape = { game: gameShape, features: featuresShape }[service];
  const opened = openFile(files.open(shape.name), shape);

  if (opened.kind !== 'opened') {
    throw new Error(opened.kind);
  }

  return opened.file;
}
