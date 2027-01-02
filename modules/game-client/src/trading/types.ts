import type { contract } from '@vers/trading-contract';
import type { useFeature } from '../feature-host/use-feature';

export type TradingClient = ReturnType<typeof useFeature<typeof contract>>;

type OffersPage = Exclude<Awaited<ReturnType<TradingClient['browse']>>, { kind: 'unknown' }>;

type OwnListings = Exclude<Awaited<ReturnType<TradingClient['readMine']>>, { kind: 'unknown' }>;

export type Offer = OffersPage['offers'][number];

export type OwnListing = OwnListings['listings'][number];

export interface Market {
  // what other players sell
  readonly offers: ReadonlyArray<Offer>;
  readonly listings: ReadonlyArray<OwnListing>;
}

// one thing that the player asked of the market, with the item as the page calls it
export type Trade =
  | {
      readonly kind: 'put-up';
      readonly name: string;
      readonly price: number;
      readonly itemID: string;
    }
  | {
      readonly kind: 'buy';
      readonly name: string;
      readonly price: number;
      readonly listingID: string;
    }
  | { readonly kind: 'take-back'; readonly name: string; readonly listingID: string };
