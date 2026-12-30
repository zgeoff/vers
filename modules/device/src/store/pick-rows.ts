import type { PlayRow, PlayRows, PlayTable } from '../types';

export function pickRows<Table extends PlayTable>(rows: PlayRows, table: Table) {
  return rows.filter(
    (row): row is Extract<PlayRow, { readonly table: Table }> => row.table === table,
  );
}
