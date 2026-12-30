import type { Engine } from '@vers/sqlite';

export function removeHoldTerms(all: Engine['all']) {
  all("UPDATE ledger_holds SET terms = '[]' WHERE ended_at_ms IS NULL", []);
}
