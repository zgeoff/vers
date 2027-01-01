import type { DeviceOutputs } from '@vers/device-contract';
import type { ItemWords } from '../../items/types';

type Content = NonNullable<DeviceOutputs['readContent']>;

type GoodsAnswer = DeviceOutputs['server']['readGoods'];

// what the content calls each thing and each stat
export type ContentWords = Pick<Content, 'stats' | 'titles'>;

export type Goods = Extract<GoodsAnswer, { kind: 'answered' }>['value'];

export type OwnedRow = Goods['gear'][number];

export type ItemLine = OwnedRow['item']['baseLines'][number];

// Worn is on this avatar, ready can go on it with no connection, and in use is held by a feature
// that could take it, such as one where the player offers it.
type OwnedState = 'free' | 'in-use' | 'ready' | 'worn';

export interface OwnedItem extends ItemWords {
  // the class of the item, which decides the slots that take it
  readonly class: string;
  readonly state: OwnedState;
}
