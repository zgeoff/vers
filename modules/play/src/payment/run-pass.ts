import type { AvatarID } from '@vers/ledger-contract';
import type { LootKeys, Replay } from '../types';
import { recordPayment } from './record-payment';
import { settleProof } from './settle-proof';
import type { Pass, Payment, Pending, Settlement } from './types';

interface Parts extends Pick<LootKeys, 'readStageKey'>, Pick<Replay, 'play'> {
  readonly readNext: (id: AvatarID) => Pending | null;
  readonly run: (id: AvatarID, work: (payment: Payment) => Settlement) => Promise<Settlement>;
}

export async function runPass(avatarID: AvatarID, parts: Parts): Promise<Pass> {
  const pending = parts.readNext(avatarID);

  if (!pending) {
    return 'idle';
  }

  const entry = pending.entry;
  const settled = pending.settled;

  if (entry.avatarID !== avatarID || settled.avatarID !== avatarID) {
    throw new Error('Wrong avatar for replay');
  }

  let stageKey = null;

  if (entry.role === 'closes') {
    const answer = await parts.readStageKey(avatarID, entry.id);

    if (answer.kind === 'unknown') {
      return 'unknown';
    }

    stageKey = answer.key;
  }

  const proof = await parts.play({ ...pending, stageKey });

  if (proof.kind !== 'proved' && proof.kind !== 'differs') {
    return proof.kind;
  }

  const result = await parts.run(avatarID, (payment) => settleProof(payment, pending, proof));

  if (result === 'held') {
    recordPayment(entry.version);
  }

  return result;
}
