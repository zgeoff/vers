import type { Tx } from '@vers/sqlite';
import { play } from '../storage/play';

// Empties each rules file. Its row stays, because the numbers of the versions go on from it.
export function removeRulesFiles(tx: Tx): void {
  tx.all(play.updateTable('play_rules_files').set({ source: '' }));
}
