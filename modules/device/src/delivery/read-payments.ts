import type { Reward } from '@vers/play/contract';

type Page =
  | {
      readonly kind: 'page';
      readonly rewards: ReadonlyArray<Reward>;
      readonly nextCursor: string | null;
    }
  | { readonly kind: 'restart' };

type ReadPage = (cursor: string | null) => Promise<Page | null>;

export async function readPayments(read: ReadPage, ids: ReadonlyArray<string>) {
  const wanted = new Set(ids);
  const payments = new Map<string, Reward>();
  const seen = new Set<string>();

  let cursor: string | null = null;

  do {
    const page: Page | null = await read(cursor);

    if (!page || page.kind === 'restart') {
      return null;
    }

    for (const reward of page.rewards) {
      if (wanted.has(reward.entryID)) {
        payments.set(reward.entryID, reward);
      }
    }

    cursor = page.nextCursor;

    if (cursor !== null) {
      if (seen.has(cursor)) {
        return null;
      }

      seen.add(cursor);
    }
  } while (cursor !== null);

  return [...payments.values()];
}
