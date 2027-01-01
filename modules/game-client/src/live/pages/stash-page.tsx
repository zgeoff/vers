import { Spinner, Tabs, Text } from '@vers/design-system';
import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { css } from '@vers/styled-system/css';
import { useContent } from '../../device/reads/use-content';
import { useSavedAvatar } from '../../device/reads/use-saved-avatar';
import { ItemEntry, ItemList } from '../../items';
import { ScreenLayout } from '../../layout';
import { collectOwnedItems } from '../items/collect-owned-items';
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

const counts = css({ columnGap: '6', display: 'flex', flexWrap: 'wrap', rowGap: '2' });
const countTitle = css({ color: 'text.muted', fontSize: 'sm' });
const countAmount = css({ fontSize: 'xl', fontWeight: 'semibold' });

function Stash(props: Readonly<StashProps>) {
  const read = useGoods(props.avatar);

  if (!read) {
    return <Spinner />;
  }

  const slots = props.content.slots;
  const goods = read.goods;

  const items = collectOwnedItems({
    rows: goods?.gear,
    gear: props.avatar.gear,
    words: props.content,
    slots,
  });

  const counted = props.content.titles.filter((title) => title.kind === 'counted');

  return (
    <>
      {read.hasFailed && <GoodsFailure hasList={goods !== null} />}
      {goods && (
        <dl className={counts}>
          {counted.map((thing) => (
            <div key={thing.name}>
              <dt className={countTitle}>{thing.title}</dt>
              <dd className={countAmount}>
                {(
                  goods.account.counts.find((count) => count.name === thing.name)?.amount ?? 0
                ).toLocaleString('en')}
              </dd>
            </div>
          ))}
        </dl>
      )}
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
