import { Button, Dialog, Spinner, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import { useGameParts } from '../../device/use-game-parts';
import { ItemEntry, ItemList } from '../../items';
import { formatState } from '../items/format-state';
import { GoodsFailure } from '../items/goods-failure';
import type { OwnedItem } from '../items/types';
import type { useGoods } from '../items/use-goods';
import type { useChoice } from './use-choice';

const scroll = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
  maxHeight: '96',
  overflowY: 'auto',
});

interface GearDialogProps {
  readonly avatarID: string;
  readonly choice: ReturnType<typeof useChoice>;

  // everything that the player owns and the slot takes
  readonly items: ReadonlyArray<OwnedItem>;
  readonly onClose: () => void;
  readonly onWorn: () => void;
  readonly read: ReturnType<typeof useGoods>;
  readonly slot: { readonly slot: string; readonly title: string };
}

export function GearDialog(props: Readonly<GearDialogProps>) {
  const avatarID = props.avatarID;
  const choice = props.choice;
  const onClose = props.onClose;
  const slot = props.slot.slot;

  // a completely offline game has every item at hand already
  const isAccount = useGameParts().play.kind === 'account';

  const handleWear = (itemID: string) => {
    choice.submitChange({
      call: (device) => device.writeChoice({ avatarID, kind: 'wear', body: { slot, itemID } }),
      onDone: props.onWorn,
    });
  };

  const handleReady = (itemID: string) => {
    choice.submitChange({ call: (device) => device.prepareGear({ avatarID, itemID }) });
  };

  const handleRelease = (itemID: string) => {
    choice.submitChange({ call: (device) => device.releaseGear({ avatarID, itemID }) });
  };

  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) {
          onClose();
        }
      }}
      open
      title={props.slot.title}
    >
      <Text>
        What you choose goes into the next fight. A running fight keeps what it began with.
      </Text>
      {choice.failure !== null && <Text role="alert">{choice.failure}</Text>}
      {props.read === undefined && <Spinner />}
      {props.read?.hasFailed === true && <GoodsFailure hasList={props.read.goods !== null} />}
      {props.read?.hasFailed === false && props.items.length === 0 && (
        <Text>You own nothing that fits here yet. Win a fight to find some.</Text>
      )}
      <div className={scroll}>
        <ItemList
          items={props.items}
          renderItem={(item) => (
            <ItemEntry item={item} mark={formatState(item.state)}>
              {(item.state === 'free' || item.state === 'ready') && (
                <>
                  {(item.state === 'ready' || isAccount) && (
                    <Button
                      disabled={choice.isPending}
                      onClick={() => {
                        const handleKeep = item.state === 'free' ? handleReady : handleRelease;

                        handleKeep(item.id);
                      }}
                      size="sm"
                      type="button"
                    >
                      {item.state === 'free' ? 'Keep ready offline' : 'Release'}
                    </Button>
                  )}
                  <Button
                    disabled={choice.isPending}
                    onClick={() => {
                      handleWear(item.id);
                    }}
                    size="sm"
                    type="button"
                  >
                    Wear
                  </Button>
                </>
              )}
            </ItemEntry>
          )}
        />
      </div>
    </Dialog>
  );
}
