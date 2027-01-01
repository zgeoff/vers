import type { Device } from '@vers/device';

interface Won {
  readonly items: ReadonlyArray<{ readonly id: string }>;
}

interface WearStep {
  readonly slot: 'body-armour' | 'weapon';
  readonly item: string;
}

export function wearItem(
  device: Pick<Device, 'writeChoice'>,
  avatarID: string,
  step: WearStep,
  rewards: ReadonlyArray<Won>,
) {
  const items = rewards.flatMap((reward) => reward.items);
  const drop = items[Number(step.item.replace('drop-', ''))];

  if (step.item !== 'none' && !drop) {
    return { kind: 'refused', reason: 'no-such-drop' } as const;
  }

  return device.writeChoice({
    avatarID,
    kind: 'wear',
    body: { slot: step.slot, itemID: drop?.id ?? null },
  });
}
