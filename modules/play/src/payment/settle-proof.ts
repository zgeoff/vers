import { pickPaidDrops } from './pick-paid-drops';
import type { Payment, Pending, Settlement, Verdict } from './types';

export function settleProof(payment: Payment, pending: Pending, proof: Verdict): Settlement {
  const entry = pending.entry;
  const settled = pending.settled;

  if (!payment.isNext(entry.id, settled.entryID)) {
    return 'moved';
  }

  if (proof.kind === 'differs') {
    payment.hold(proof);

    return 'held';
  }

  const state = proof.state;
  const figures = proof.figures;

  if (state.avatarID !== entry.avatarID || state.entryID !== entry.id) {
    throw new Error('Replay returned a different entry');
  }

  const fault = payment.checkReportFigures(figures);

  if (fault) {
    payment.hold({ kind: 'differs', differences: [fault] });

    return 'held';
  }

  payment.settle(state, state.xp - settled.xp);

  if (entry.role !== 'closes') {
    return 'settled';
  }

  const account = payment.readAccount(entry.avatarID);
  const paid = pickPaidDrops(proof.drops, account);

  const answer = payment.submit({
    key: entry.id,
    moves: [{ kind: 'mint', to: entry.avatarID, ...paid }],
  });

  if (answer.kind !== 'done') {
    throw new Error(`Mint failed: ${answer.kind}`);
  }

  const worn = proof.worn.map((item) => ({ ...item, lentBy: null }));

  payment.addReport({ entry, figures, worn, xp: state.xp, economy: account.economy });

  return 'settled';
}
