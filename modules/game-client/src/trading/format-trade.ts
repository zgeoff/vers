import { match } from 'ts-pattern';
import type { Trade } from './types';

interface TradeOutcome {
  readonly trade: Trade;
  readonly answer:
    | { readonly kind: 'cancelled' | 'cannot-trade' | 'done' | 'gone' | 'in-use' | 'unknown' }
    | { readonly kind: 'refused'; readonly why: string };

  // whether the player's yes went out
  readonly hasAgreed: boolean;
}

// what the market says after the player asked something of it, with what they can do about it
export function formatTrade(outcome: TradeOutcome): string {
  const trade = outcome.trade;
  const name = trade.name;

  return match(outcome.answer)
    .with({ kind: 'done' }, () => formatDone(trade))
    .with({ kind: 'cancelled' }, () =>
      trade.kind === 'buy' ? `You didn't buy ${name}.` : `${name} is not for sale. You kept it.`,
    )
    .with({ kind: 'gone' }, () =>
      trade.kind === 'buy'
        ? `${name} is gone, and you kept your gold. It was sold, its seller took it back, or its time ran out.`
        : `${name} is no longer for sale, so there is nothing to take back.`,
    )
    .with({ kind: 'cannot-trade' }, () => `This avatar can't trade, so you kept ${name}.`)
    .with(
      { kind: 'in-use' },
      () =>
        `${name} is still in use, by a fight that isn't paid yet or by another device. You still have it. Take it off there, or try again in a moment.`,
    )
    .with({ kind: 'unknown' }, () =>
      outcome.hasAgreed
        ? formatUnanswered(trade)
        : 'The market could not be reached. Nothing has changed. Try again.',
    )
    .with({ kind: 'refused', why: 'too-little' }, () => `You don't have enough gold for ${name}.`)
    .with(
      { kind: 'refused', why: 'held' },
      () => `${name} is held elsewhere, such as in another trade. Take it back before you sell it.`,
    )
    .with(
      { kind: 'refused', why: 'not-yours' },
      { kind: 'refused', why: 'no-such-thing' },
      () => `${name} is no longer yours, so you can't sell it.`,
    )
    .with(
      { kind: 'refused' },
      (refused) => `The game refused this (${refused.why}). Nothing has changed.`,
    )
    .exhaustive();
}

function formatDone(trade: Trade): string {
  return match(trade)
    .with(
      { kind: 'put-up' },
      (sale) =>
        `${sale.name} is for sale at ${formatGold(sale.price)} for a day. It comes back to you if nobody buys it.`,
    )
    .with(
      { kind: 'buy' },
      (purchase) => `You bought ${purchase.name} for ${formatGold(purchase.price)}.`,
    )
    .with({ kind: 'take-back' }, (taken) => `You took ${taken.name} back.`)
    .exhaustive();
}

function formatGold(amount: number): string {
  return `${amount.toLocaleString('en')} gold`;
}

function formatUnanswered(trade: Trade): string {
  const name = trade.name;

  return match(trade.kind)
    .with(
      'buy',
      () =>
        `The market hasn't answered yet, so ${name} may be yours. Check to find out. You can't pay for it twice.`,
    )
    .with(
      'put-up',
      () => `The market hasn't answered yet, so ${name} may be for sale. Check to find out.`,
    )
    .with(
      'take-back',
      () => `The market hasn't answered yet, so you may have ${name} back. Check to find out.`,
    )
    .exhaustive();
}
