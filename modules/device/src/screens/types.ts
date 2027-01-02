import type { DeviceCalls, DeviceOutputs, ShownAvatar } from '@vers/device-contract';
import type { FactReader, RecordReader } from '@vers/rules';
import type { Device } from '../types';

export type ListedAvatar = DeviceOutputs['listAvatars'][number];

export type ShownLevelUps = ShownAvatar['summary']['levelUps'][number];

export type ShownContent = NonNullable<DeviceOutputs['readContent']>;

export type ShownNode = DeviceOutputs['readMap'][number];

export interface SavedGear {
  readonly shown: ShownAvatar['gear'];
  readonly facts: FactReader;
  readonly records: RecordReader;
}

// The last three are no calls of a page. What the game answers to a screen ends in them
export type PageCalls = DeviceCalls & Pick<Device, 'askToUpdate' | 'setOffline' | 'writeName'>;

export interface Page {
  readonly calls: PageCalls;

  // its port is gone, so it counts as hidden and its watches end
  readonly close: () => void;
}
