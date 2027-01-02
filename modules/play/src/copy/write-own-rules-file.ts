import type { SQLiteFile } from '@vers/sqlite';
import { play } from '../storage/play';
import type { RulesSource } from '../types';

// Makes the app's own rules file the only code in a file that came from elsewhere. Each version on
// another rules file takes no more play, and every fight on it is already paid.
export function writeOwnRulesFile(file: SQLiteFile, own: RulesSource): void {
  file.run((tx) => {
    tx.all(play.updateTable('play_rules_files').set({ source: '' }).where('hash', '!=', own.hash));

    tx.all(
      play.updateTable('play_rules_files').set({ source: own.source }).where('hash', '=', own.hash),
    );

    tx.all(
      play
        .updateTable('play_rules_versions')
        .set({ play_format: 0 })
        .where('file_hash', '!=', own.hash),
    );
  });
}
