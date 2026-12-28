export interface LedgerTables {
  ledger_avatars: {
    avatar_id: string;
    economy: string;
    change_number: number;
    ended_at_ms: number | null;
  };
  ledger_balances: {
    owner: string;
    name: string;
    amount: number;
    grant_id: string;
  };
  ledger_batches: {
    feature: string;
    key: string;
    moves: string;
    consents: string;
    moved: string;
    done_at_ms: number;
  };
  ledger_faucets: {
    feature: string;
    name: string;
    day: number;
    made: number;
  };
  ledger_holds: {
    feature: string;
    id: string;
    item_id: string;
    owner: string;
    terms: string;
    ended_at_ms: number | null;
  };
  ledger_items: {
    id: string;
    item: string;
    owner: string | null;
  };
}
