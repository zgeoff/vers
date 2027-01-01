import { match } from 'ts-pattern';
import type { OwnedItem } from './types';

// the mark beside an item that the player can't simply use or sell, null for a free one
export function formatState(state: OwnedItem['state']): string | null {
  return match(state)
    .with('free', () => null)
    .with('in-use', () => 'In use')
    .with('ready', () => 'Ready offline')
    .with('worn', () => 'Worn')
    .exhaustive();
}
