import { createQueries } from '@vers/sqlite';
import type { Tx } from '@vers/sqlite';

const queries = createQueries<{ play_numbers: { id: string; value: number } }>();

interface NumberState {
  value: number;
}

export function seedNumber(tx: Tx, id: string, state: NumberState) {
  tx.all(queries.updateTable('play_numbers').set({ value: state.value }).where('id', '=', id));
}
