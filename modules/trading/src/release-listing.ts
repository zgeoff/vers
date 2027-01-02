import type { FeatureLedger } from '@vers/feature';
import { match } from 'ts-pattern';

// Gives the item back to its seller, unless a buyer was first. Each try sends the same batch.
export async function releaseListing(ledger: FeatureLedger, listingID: string) {
  const answer = await ledger.submit({
    key: `${listingID}/back`,
    moves: [{ kind: 'release', holdID: listingID }],
    consents: [],
  });

  return match(answer)
    .with({ kind: 'done' }, () => 'done' as const)
    .with({ kind: 'unknown' }, () => 'unknown' as const)
    .with({ kind: 'refused', why: 'hold-ended' }, () => 'hold-ended' as const)
    .with({ kind: 'refused', why: 'no-such-hold' }, () => 'no-such-hold' as const)
    .with({ kind: 'refused' }, { kind: 'in-use' }, (refused) => {
      throw new Error(`The game refused to give back ${listingID}: ${JSON.stringify(refused)}`);
    })
    .exhaustive();
}
