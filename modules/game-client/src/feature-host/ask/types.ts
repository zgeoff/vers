import type { DeviceOutputs } from '@vers/device-contract';

export interface Unnamed {
  readonly itemIDs: ReadonlyArray<string>;
  readonly avatarIDs: ReadonlyArray<string>;
}

// what the game says of the goods and the avatars of other players
export type NamedGoods = Extract<
  DeviceOutputs['server']['readNames'],
  { kind: 'answered' }
>['value'];
