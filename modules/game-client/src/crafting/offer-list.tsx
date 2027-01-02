import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { Button, Spinner, Text } from '@vers/design-system';
import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { css } from '@vers/styled-system/css';
import { useScreen } from '../feature-host/use-feature';
import { ItemEntry, ItemList } from '../items';
import { collectOwnedItems } from '../live/items/collect-owned-items';
import { CountList } from '../live/items/count-list';
import { formatCraftLine } from '../live/items/format-craft-line';
import { formatState } from '../live/items/format-state';
import { useGoods } from '../live/items/use-goods';
import { formatPrice } from './format-price';
import { formatRefusal } from './format-refusal';
import { readOffers } from './read-offers';
import type { CraftChoice, CraftingClient } from './types';

interface OfferListProps {
  readonly avatar: ShownAvatar;
  readonly content: NonNullable<DeviceOutputs['readContent']>;
  readonly crafting: CraftingClient;

  // the item that the last craft made, or null
  readonly madeID: string | null;
  readonly onCraft: (choice: CraftChoice) => void;
}

const ASK_AGAIN_MS = 10_000;
const recipe = css({ display: 'grid', gap: '2', justifyItems: 'start' });
const possible = css({ color: 'text.muted', fontSize: 'sm' });

export function OfferList(props: Readonly<OfferListProps>) {
  const screen = useScreen();
  const read = useGoods(props.avatar);
  const goods = read?.goods ?? null;
  const words = props.content;

  // asked for again each time that the player's goods change, such as after a craft
  const offers = useQuery({
    queryKey: ['crafting', 'listOffers', screen.avatarID, goods?.account.changeNumber],
    enabled: goods !== null,
    networkMode: 'always',
    placeholderData: keepPreviousData,
    retry: false,
    throwOnError: true,
    refetchInterval: (asked) => (asked.state.data === null ? ASK_AGAIN_MS : false),
    queryFn: () => readOffers(props.crafting),
  });

  if ((read?.hasFailed === true && !goods) || offers.data === null) {
    return <output>The recipes could not be reached. The page asks again by itself.</output>;
  }

  if (!goods || !offers.data) {
    return <Spinner />;
  }

  const costs = offers.data.costs;
  const byItem = offers.data.byItem;

  const owned = collectOwnedItems({
    rows: goods.gear,
    gear: props.avatar.gear,
    words,
    slots: words.slots,
  });

  const offered = owned.filter((item) => byItem.has(item.id));
  const made = owned.find((item) => item.id === props.madeID);

  return (
    <>
      <CountList goods={goods} titles={words.titles.filter((title) => costs.has(title.name))} />
      {made && <ItemEntry item={made} mark="Just made" />}
      {offered.length === 0 && (
        <Text>Nothing to craft on. Win a fight to find gear that a recipe fits.</Text>
      )}
      <ItemList
        items={offered}
        renderItem={(item) => (
          <ItemEntry item={item} mark={formatState(item.state)}>
            {(byItem.get(item.id) ?? []).map((offer) => {
              const choice = { ...offer, item };
              const refusal = formatRefusal(choice, goods.account.counts, words.titles);

              return (
                <div key={offer.recipe.craft} className={recipe}>
                  {offer.adds.length > 0 && (
                    <div>
                      <Text>{`${offer.recipe.title} adds one line:`}</Text>
                      {offer.adds.map((line) => (
                        <Text key={line.affix} className={possible}>
                          {formatCraftLine(line, words.stats)}
                        </Text>
                      ))}
                    </div>
                  )}
                  {refusal !== null && <Text>{refusal}</Text>}
                  <Button
                    aria-label={`${offer.recipe.title} ${item.name}`}
                    disabled={refusal !== null}
                    onClick={() => {
                      props.onCraft(choice);
                    }}
                    type="button"
                  >
                    {`${offer.recipe.title} for ${formatPrice(offer.recipe.price, words.titles)}`}
                  </Button>
                </div>
              );
            })}
          </ItemEntry>
        )}
      />
    </>
  );
}
