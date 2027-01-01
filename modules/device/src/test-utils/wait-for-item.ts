import type { ShownItem } from '@vers/device-contract';

export async function waitForItem(
  items: AsyncGenerator<ShownItem>,
  matches: (item: ShownItem) => boolean,
): Promise<ShownItem> {
  const next = await items.next();

  if (next.done === true) {
    throw new Error('the watch ended');
  }

  return matches(next.value) ? next.value : waitForItem(items, matches);
}

export function waitForDoing(items: AsyncGenerator<ShownItem>, kind: string) {
  return waitForItem(items, (item) => item.kind === 'status' && item.status.doing.kind === kind);
}
