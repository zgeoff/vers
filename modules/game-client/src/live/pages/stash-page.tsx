import { Spinner, Tabs, Text } from '@vers/design-system';
import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { useContent } from '../../device/reads/use-content';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { ItemEntry, ItemList } from '../../items';
import { ScreenLayout } from '../../layout';
import { collectOwnedItems } from '../items/collect-owned-items';
import { CountList } from '../items/count-list';
import { formatState } from '../items/format-state';
import { GoodsFailure } from '../items/goods-failure';
import type { OwnedItem } from '../items/types';
import { useGoods } from '../items/use-goods';

export function StashPage() {
  const avatar = useSavedAvatar().data;
  const content = useContent().data;

  return (
    <ScreenLayout title="Stash">
      {avatar && content ? <Stash avatar={avatar} content={content} /> : <Spinner />}
    </ScreenLayout>
  );
}

interface StashProps {
  readonly avatar: ShownAvatar;
  readonly content: NonNullable<DeviceOutputs['readContent']>;
}

function Stash(props: Readonly<StashProps>) {
  const read = useGoods(props.avatar);

  if (!read) {
    return <Spinner />;
  }

  const slots = props.content.slots;
  const goods = read.goods;

  // a count of zero would name what the player has never met
  const held = props.content.titles.filter(
    (title) =>
      goods?.account.counts.some((count) => count.name === title.name && count.amount > 0) === true,
  );

  const items = collectOwnedItems({
    rows: goods?.gear,
    gear: props.avatar.gear,
    words: props.content,
    slots,
  });

  return (
    <>
      {read.hasFailed && <GoodsFailure hasList={goods !== null} />}
      {goods && <CountList goods={goods} titles={held} />}
      <Tabs
        items={[
          { content: <StashItems items={items} />, label: `All (${items.length})`, value: 'all' },
          ...slots.map((slot) => {
            const fitting = items.filter((item) => slot.takes.includes(item.class));

            return {
              content: <StashItems items={fitting} />,
              label: `${slot.title} (${fitting.length})`,
              value: `slot ${slot.slot}`,
            };
          }),
        ]}
      />
    </>
  );
}

function StashItems(props: Readonly<{ items: ReadonlyArray<OwnedItem> }>) {
  if (props.items.length === 0) {
    return <Text>Nothing here yet. Win a fight to find some.</Text>;
  }

  return (
    <ItemList
      items={props.items}
      renderItem={(item) => <ItemEntry item={item} mark={formatState(item.state)} />}
    />
  );
}
