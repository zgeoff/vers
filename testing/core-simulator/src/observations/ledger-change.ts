import { z } from 'zod';

const balance = z.object({
  owner: z.string(),
  name: z.string(),
  amount: z.int(),
  grantID: z.string(),
});

const item = z.object({ owner: z.string(), itemID: z.string() });

const batch = z.object({
  rowid: z.int(),
  feature: z.string(),
  key: z.string(),
  moves: z.string(),
  consents: z.string(),
  done_at_ms: z.int(),
});

export const ledgerChange = z.object({
  goods: z.object({ items: z.array(item), counts: z.array(balance) }),
  batches: z.array(batch),
});

export type LedgerChange = z.infer<typeof ledgerChange>;
