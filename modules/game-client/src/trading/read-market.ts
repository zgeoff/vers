import type { Market, Offer, TradingClient } from './types';

// what others sell and what the player listed, or null when the market gave no answer
export async function readMarket(trading: TradingClient): Promise<Market | null> {
  const mine = await trading.readMine({});

  if ('kind' in mine) {
    return null;
  }

  const offers: Array<Offer> = [];
  let afterID: string | null = null;

  do {
    const page: Awaited<ReturnType<TradingClient['browse']>> = await trading.browse({ afterID });

    if ('kind' in page) {
      return null;
    }

    offers.push(...page.offers);

    afterID = page.nextID;
  } while (afterID !== null);

  return { offers, listings: mine.listings };
}
