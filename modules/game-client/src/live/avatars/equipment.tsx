import { Button, Heading, Text } from '@vers/design-system';
import type { DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import { css } from '@vers/styled-system/css';
import { useState } from 'react';
import { ItemEntry } from '../../items';
import { collectOwnedItems } from '../items/collect-owned-items';
import { useGoods } from '../items/use-goods';
import { GearDialog } from './gear-dialog';
import { useChoice } from './use-choice';

const slotStyles = css({ display: 'flex', flexDirection: 'column', gap: '1' });

interface EquipmentProps {
  readonly avatar: ShownAvatar;
  readonly content: NonNullable<DeviceOutputs['readContent']>;
}

// each slot, with what the next fight starts with in it
export function Equipment(props: Readonly<EquipmentProps>) {
  const avatarID = props.avatar.identity.avatarID;
  const gear = props.avatar.gear;
  const slots = props.content.slots;

  const known = new Set(slots.map((slot) => slot.slot));

  // what the avatar wears in a slot that the game no longer has can still come off
  const goneSlots = Object.keys(gear.worn)
    .filter((slot) => !known.has(slot))
    .map((slot) => ({ slot, title: slot, takes: [] }));

  const read = useGoods(props.avatar);
  const choice = useChoice();
  const [openSlot, setOpenSlot] = useState<string | null>(null);

  const items = collectOwnedItems({
    rows: read?.goods?.gear,
    gear,
    words: props.content,
    slots,
  });

  const opened = slots.find((slot) => slot.slot === openSlot);

  return (
    <>
      {[...slots, ...goneSlots].map((slot) => {
        const worn = items.find((item) => item.id === gear.worn[slot.slot]);

        return (
          <section aria-label={slot.title} className={slotStyles} key={slot.slot}>
            <Heading level={5}>{slot.title}</Heading>
            {worn ? (
              <ItemEntry item={worn}>
                <Button
                  disabled={choice.isPending}
                  onClick={() => {
                    choice.submitChange({
                      call: (device) =>
                        device.writeChoice({
                          avatarID,
                          kind: 'wear',
                          body: { slot: slot.slot, itemID: null },
                        }),
                    });
                  }}
                  size="sm"
                  type="button"
                >
                  Take off
                </Button>
              </ItemEntry>
            ) : (
              <Text>Nothing worn</Text>
            )}
            {known.has(slot.slot) && (
              <Button
                onClick={() => {
                  choice.clear();

                  setOpenSlot(slot.slot);
                }}
                size="sm"
                type="button"
              >
                {`Choose ${slot.title.toLowerCase()}`}
              </Button>
            )}
          </section>
        );
      })}
      {!opened && choice.failure !== null && <Text role="alert">{choice.failure}</Text>}
      {opened && (
        <GearDialog
          avatarID={avatarID}
          choice={choice}
          items={items.filter((item) => opened.takes.includes(item.class))}
          onClose={() => {
            choice.clear();

            setOpenSlot(null);
          }}
          onWorn={() => {
            // the player can have opened another slot while the item went on
            setOpenSlot((current) => (current === opened.slot ? null : current));
          }}
          read={read}
          slot={opened}
        />
      )}
    </>
  );
}
