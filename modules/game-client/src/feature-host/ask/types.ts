import type { DeviceOutputs } from '@vers/device-contract';
import type { Craft } from '@vers/ledger-contract';

export interface Unnamed {
  readonly itemIDs: ReadonlyArray<string>;
  readonly avatarIDs: ReadonlyArray<string>;
  readonly crafts: ReadonlyArray<Pick<Craft, 'craft' | 'itemID' | 'revision'>>;
}

// what the game says of the goods and the avatars of other players, and of what each craft may add
export type NamedGoods = Extract<
  DeviceOutputs['server']['readNames'],
  { kind: 'answered' }
>['value'];
