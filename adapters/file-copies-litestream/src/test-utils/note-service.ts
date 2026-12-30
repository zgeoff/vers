import { existsSync, rmSync } from 'node:fs';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { notesShape } from './notes-shape';

// Stands in for a service: it opens its file, writes each note left in the inbox, and stops on a
// signal.
const path = process.env['FILE'] ?? '';
const engine = openBunEngine(path);
const opened = openFile(engine, notesShape);

if (opened.kind !== 'opened') {
  throw new Error(opened.kind);
}

process.once('SIGTERM', () => {
  opened.file.close();
  process.exit(0);
});

setInterval(() => {
  const inbox = `${path}.inbox`;

  if (existsSync(inbox)) {
    engine.all("INSERT INTO notes_kept(state) VALUES ('open')", []);

    rmSync(inbox);
  }

  if (existsSync(`${path}.crash`)) {
    process.exit(7);
  }
}, 20);
