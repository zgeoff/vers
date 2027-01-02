import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Button, Heading, Spinner, Text } from '@vers/design-system';
import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { css } from '@vers/styled-system/css';
import type { ReactNode } from 'react';
import { useState } from 'react';
import { match } from 'ts-pattern';
import { useGameParts } from '../device/use-game-parts';
import { useScreen } from '../feature-host/use-feature';
import { ItemEntry, ItemList } from '../items';
import { formatDuration } from '../live/away/format-duration';
import { buildItemWords } from '../live/items/build-item-words';
import { collectOwnedItems } from '../live/items/collect-owned-items';
import { CountList } from '../live/items/count-list';
import { formatState } from '../live/items/format-state';
import type { OwnedItem } from '../live/items/types';
import { useGoods } from '../live/items/use-goods';
import { MARKET_KEY } from './constants';
import { PriceDialog } from './price-dialog';
import { readMarket } from './read-market';
import type { Market, OwnListing, Trade, TradingClient } from './types';

interface MarketListsProps {
  readonly avatar: ShownAvatar;
  readonly content: NonNullable<DeviceOutputs['readContent']>;
  readonly onTrade: (trade: Trade) => void;
  readonly trading: TradingClient;
}

const ASK_AGAIN_MS = 10_000;

// other players list and buy while the page is open
const REFRESH_MS = 60_000;

export function MarketLists(props: Readonly<MarketListsProps>) {
  const clock = useGameParts().clock;
  const queryClient = useQueryClient();
  const screen = useScreen();
  const read = useGoods(props.avatar);
  const goods = read?.goods ?? null;
  const words = props.content;
  const [priced, setPriced] = useState<OwnedItem | null>(null);
  const queryKey = [...MARKET_KEY, screen.avatarID];

  const market = useQuery({
    queryKey,
    enabled: goods?.account.economy === 'trade',
    networkMode: 'always',
    retry: false,
    throwOnError: true,
    refetchInterval: (asked) => (asked.state.data === null ? ASK_AGAIN_MS : REFRESH_MS),
    queryFn: async (): Promise<Market | null> => {
      const before = queryClient.getQueryData<Market | null>(queryKey);

      const after = await readMarket(props.trading);

      // another player paid, or an item came back, so the goods on the page are out of date
      if (before && after && countEnded(after) > countEnded(before)) {
        screen.askForNews();
      }

      return after;
    },
  });

  if (goods && goods.account.economy !== 'trade') {
    return (
      <Text>
        This avatar lives on what it finds itself, so it can&apos;t trade with other players. Play
        an avatar that trades to use the market.
      </Text>
    );
  }

  const gold = goods && (
    <CountList goods={goods} titles={words.titles.filter((title) => title.name === 'gold')} />
  );

  if ((read?.hasFailed === true && !goods) || market.data === null) {
    return (
      <>
        {gold}
        <output>The market could not be reached. It asks again by itself.</output>
      </>
    );
  }

  if (!goods || !market.data) {
    return <Spinner />;
  }

  const nowMs = clock.now();
  const owned = goods.account.counts.find((count) => count.name === 'gold')?.amount ?? 0;

  const offers = market.data.offers.map((offer) => ({
    id: offer.listingID,
    item: buildItemWords(offer.item, words),
    price: offer.price,
    left: formatDuration(offer.endsAtMs - nowMs),
  }));

  const listings = market.data.listings.map((listing) => ({
    id: listing.listingID,
    item: buildItemWords(listing.item, words),
    isOpen: listing.state === 'open',
    status: formatListing(listing, nowMs),
  }));

  const own = collectOwnedItems({
    rows: goods.gear,
    gear: props.avatar.gear,
    words,
    slots: words.slots,
  }).filter((item) => item.state !== 'in-use');

  return (
    <>
      {gold}
      <MarketSection title="For sale by other players">
        {offers.length === 0 && <Text>Nobody else sells anything now.</Text>}
        <ItemList
          items={offers}
          renderItem={(offer) => (
            <ItemEntry item={offer.item}>
              <Text>{`${offer.price.toLocaleString('en')} gold, ${offer.left} left`}</Text>
              {offer.price > owned ? (
                <Text>You need more gold</Text>
              ) : (
                <Button
                  aria-label={`Buy ${offer.item.name}`}
                  onClick={() => {
                    props.onTrade({
                      kind: 'buy',
                      name: offer.item.name,
                      price: offer.price,
                      listingID: offer.id,
                    });
                  }}
                  type="button"
                >
                  Buy
                </Button>
              )}
            </ItemEntry>
          )}
        />
      </MarketSection>
      {listings.length > 0 && (
        <MarketSection title="Your listings">
          <ItemList
            items={listings}
            renderItem={(listing) => (
              <ItemEntry item={listing.item}>
                <Text>{listing.status}</Text>
                {listing.isOpen && (
                  <Button
                    aria-label={`Take back ${listing.item.name}`}
                    onClick={() => {
                      props.onTrade({
                        kind: 'take-back',
                        name: listing.item.name,
                        listingID: listing.id,
                      });
                    }}
                    type="button"
                  >
                    Take back
                  </Button>
                )}
              </ItemEntry>
            )}
          />
        </MarketSection>
      )}
      <MarketSection title="Your items">
        {own.length === 0 && <Text>Nothing to sell. Win a fight to find some gear.</Text>}
        <ItemList
          items={own}
          renderItem={(item) => (
            <ItemEntry item={item} mark={formatState(item.state)}>
              {item.state === 'free' && (
                <Button
                  aria-label={`Sell ${item.name}`}
                  onClick={() => {
                    setPriced(item);
                  }}
                  type="button"
                >
                  Sell
                </Button>
              )}
            </ItemEntry>
          )}
        />
      </MarketSection>
      {priced && (
        <PriceDialog
          name={priced.name}
          onClose={() => {
            setPriced(null);
          }}
          onPrice={(price) => {
            setPriced(null);

            props.onTrade({ kind: 'put-up', name: priced.name, price, itemID: priced.id });
          }}
        />
      )}
    </>
  );
}

function countEnded(market: Market): number {
  return market.listings.filter((listing) => listing.state !== 'open').length;
}

// where a listing of the player's own stands, in words
function formatListing(listing: OwnListing, nowMs: number): string {
  const price = `${listing.price.toLocaleString('en')} gold`;

  return match(listing.state)
    .with('open', () => `${price}, ${formatDuration(listing.endsAtMs - nowMs)} left`)
    .with('sold', () => `Sold for ${price}`)
    .with('ran-out', () => `Nobody bought it at ${price}. You have it back.`)
    .with('closed', () => 'It was taken down. You have it back.')
    .exhaustive();
}

interface MarketSectionProps {
  readonly children: ReactNode;
  readonly title: string;
}

const section = css({ display: 'flex', flexDirection: 'column', gap: '2' });

function MarketSection(props: Readonly<MarketSectionProps>) {
  return (
    <section aria-label={props.title} className={section}>
      <Heading level={4}>{props.title}</Heading>
      {props.children}
    </section>
  );
}
