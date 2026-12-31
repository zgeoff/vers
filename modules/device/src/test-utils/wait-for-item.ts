import type { WatchedItem } from '../screens/types';

export async function waitForItem(
  items: AsyncGenerator<WatchedItem>,
  matches: (item: WatchedItem) => boolean,
): Promise<WatchedItem> {
  const next = await items.next();

  if (next.done === true) {
    throw new Error('the watch ended');
  }

  return matches(next.value) ? next.value : waitForItem(items, matches);
}

export function waitForDoing(items: AsyncGenerator<WatchedItem>, kind: string) {
  return waitForItem(items, (item) => item.kind === 'status' && item.status.doing.kind === kind);
}
