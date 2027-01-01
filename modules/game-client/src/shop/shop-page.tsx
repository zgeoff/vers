import { keepPreviousData, useMutation, useQuery } from '@tanstack/react-query';
import { Button, Spinner, Text } from '@vers/design-system';
import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { contract } from '@vers/shop-contract';
import { css } from '@vers/styled-system/css';
import { P, match } from 'ts-pattern';
import { useContent } from '../device/reads/use-content';
import { useSavedAvatar } from '../device/reads/use-saved-avatar';
import { useFeature, useScreen } from '../feature-host/use-feature';
import { ItemEntry, ItemList } from '../items';
import { collectOwnedItems } from '../live/items/collect-owned-items';
import { CountList } from '../live/items/count-list';
import { formatState } from '../live/items/format-state';
import type { OwnedItem } from '../live/items/types';
import { useGoods } from '../live/items/use-goods';
import { formatSale } from './format-sale';

interface SaleTry {
  readonly item: OwnedItem;

  // what the earlier tries left unanswered
  readonly unanswered: OwnedItem | null;
}

interface SaleResult {
  readonly message: string;

  // the last item whose sale the player agreed to and got no answer for, or null
  readonly unanswered: OwnedItem | null;
}

const status = css({
  alignItems: 'center',
  backgroundColor: 'bg.panel',
  display: 'flex',
  gap: '4',
  padding: '2',
  position: 'sticky',
  top: '0',
  zIndex: '[1]',
});

export function ShopPage() {
  const screen = useScreen();
  const shop = useFeature('shop', contract);
  const avatar = useSavedAvatar().data;
  const content = useContent().data;

  // it outlives the list, which goes with the connection
  const sale = useMutation({
    networkMode: 'always',
    throwOnError: true,
    mutationFn: async (attempt: SaleTry): Promise<SaleResult> => {
      const item = attempt.item;
      const isCheck = attempt.unanswered?.id === item.id;
      const refusal = isCheck ? null : formatWorn(item);

      if (refusal !== null) {
        return { message: refusal, unanswered: attempt.unanswered };
      }

      let hasAgreed = isCheck;

      const answer = await screen.payWithYes((yes) => {
        hasAgreed ||= yes !== null;

        return shop.sell({ itemID: item.id, yes });
      });

      const message = formatSale({ answer, name: item.name, hasAgreed });

      if (answer.kind === 'unknown' && hasAgreed) {
        return { message, unanswered: item };
      }

      return { message, unanswered: isCheck ? null : attempt.unanswered };
    },
  });

  const unanswered = sale.data?.unanswered ?? null;
  const message = sale.isPending ? `Selling ${sale.variables.item.name}…` : sale.data?.message;

  const sell = (item: OwnedItem) => {
    // the button stays enabled, so it has the focus again once the question closes
    if (!sale.isPending) {
      sale.mutate({ item, unanswered });
    }
  };

  return (
    <>
      {message !== undefined && (
        <div className={status}>
          <output>{message}</output>
          {unanswered && screen.connected && (
            <Button
              onClick={() => {
                sell(unanswered);
              }}
              type="button"
            >
              {`Check sale of ${unanswered.name}`}
            </Button>
          )}
        </div>
      )}
      {match({ isConnected: screen.connected, avatar, content })
        .with({ isConnected: false }, () => (
          <Text>The shop needs a connection. It opens again once you are online.</Text>
        ))
        .with({ avatar: P.nonNullable, content: P.nonNullable }, (open) => (
          <OfferList avatar={open.avatar} content={open.content} onSell={sell} shop={shop} />
        ))
        .otherwise(() => (
          <Spinner />
        ))}
    </>
  );
}

// The game refuses an item that an avatar wears, but only once the player has agreed to the sale.
function formatWorn(item: OwnedItem): string | null {
  if (item.state === 'worn') {
    return `You are wearing ${item.name}. Take it off on the Avatar page to sell it.`;
  }

  return item.state === 'ready'
    ? `${item.name} is kept ready offline. Release it on the Avatar page to sell it.`
    : null;
}

type ShopClient = ReturnType<typeof useFeature<typeof contract>>;

interface OfferListProps {
  readonly avatar: ShownAvatar;
  readonly content: NonNullable<DeviceOutputs['readContent']>;
  readonly onSell: (item: OwnedItem) => void;
  readonly shop: ShopClient;
}

const ASK_AGAIN_MS = 10_000;

function OfferList(props: Readonly<OfferListProps>) {
  const screen = useScreen();
  const read = useGoods(props.avatar);
  const goods = read?.goods ?? null;

  // the prices are asked for again each time that the player's goods change, such as after a sale
  const offers = useQuery({
    queryKey: ['shop', 'listOffers', screen.avatarID, goods?.account.changeNumber],
    enabled: goods !== null,
    networkMode: 'always',
    placeholderData: keepPreviousData,
    retry: false,
    throwOnError: true,
    refetchInterval: (asked) => (asked.state.data === null ? ASK_AGAIN_MS : false),
    queryFn: () => readOffers(props.shop),
  });

  const prices = offers.data;

  const gold = goods && (
    <CountList
      goods={goods}
      titles={props.content.titles.filter((title) => title.name === 'gold')}
    />
  );

  if ((read?.hasFailed === true && !goods) || prices === null) {
    return (
      <>
        {gold}
        <output>The shop could not be reached. It asks again by itself.</output>
      </>
    );
  }

  if (!goods || !prices) {
    return <Spinner />;
  }

  const offered = collectOwnedItems({
    rows: goods.gear,
    gear: props.avatar.gear,
    words: props.content,
    slots: props.content.slots,
  }).flatMap((item) => {
    const price = prices.get(item.id);

    return price === undefined ? [] : [{ ...item, price }];
  });

  return (
    <>
      {gold}
      {offered.length === 0 && <Text>Nothing to sell. Win a fight to find some gear.</Text>}
      <ItemList
        items={offered}
        renderItem={(item) => (
          <ItemEntry item={item} mark={formatState(item.state)}>
            <Text>{`${item.price} gold`}</Text>
            <Button
              aria-label={`Sell ${item.name}`}
              onClick={() => {
                props.onSell(item);
              }}
              type="button"
            >
              Sell
            </Button>
          </ItemEntry>
        )}
      />
    </>
  );
}

// the price of each item that the shop buys, or null when it gave no answer
async function readOffers(shop: ShopClient): Promise<ReadonlyMap<string, number> | null> {
  const prices = new Map<string, number>();

  let afterID: string | null = null;

  do {
    const page: Awaited<ReturnType<ShopClient['listOffers']>> = await shop.listOffers({ afterID });

    if ('kind' in page) {
      return null;
    }

    for (const offer of page.offers) {
      prices.set(offer.itemID, offer.price);
    }

    afterID = page.nextID;
  } while (afterID !== null);

  return prices;
}
