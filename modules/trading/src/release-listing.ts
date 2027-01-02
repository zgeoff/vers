import type { FeatureLedger } from '@vers/feature';

// Gives the item back to its seller, unless a buyer was first. Each try sends the same batch.
export async function releaseListing(ledger: FeatureLedger, listingID: string) {
  const answer = await ledger.submit({
    key: `${listingID}/back`,
    moves: [{ kind: 'release', holdID: listingID }],
    consents: [],
  });

  if (answer.kind === 'done' || answer.kind === 'unknown') {
    return answer.kind;
  }

  if (answer.kind === 'refused' && (answer.why === 'hold-ended' || answer.why === 'no-such-hold')) {
    return answer.why;
  }

  throw new Error(`The game refused to give back ${listingID}: ${JSON.stringify(answer)}`);
}
