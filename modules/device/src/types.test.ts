import { expectTypeOf, test } from 'bun:test';
import type {
  DeviceOutputs,
  ShownAvatar,
  ShownFrame,
  ShownItem,
  ShownStatus,
} from '@vers/device-contract';
import type { PageCalls, WatchedItem } from './screens/types';
import type { DeviceStatus, PlayPorts, SavedAvatar } from './types';

type Published = Parameters<PlayPorts['screens']['publishFrame']>[1];

test('it publishes a status that the contract carries', () => {
  expectTypeOf<DeviceStatus>().toExtend<ShownStatus>();
  expectTypeOf<ShownStatus>().toExtend<DeviceStatus>();
});

test('it publishes a frame that the contract carries', () => {
  expectTypeOf<Published['frame']>().toExtend<ShownFrame>();
  expectTypeOf<ShownFrame>().toExtend<Published['frame']>();
});

test('it answers each call of the contract that needs no server, and shows what a watch carries', () => {
  expectTypeOf<Exclude<keyof PageCalls, 'setOffline' | 'writeName'>>().toEqualTypeOf<
    Exclude<keyof DeviceOutputs, 'server'>
  >();

  expectTypeOf<WatchedItem>().toExtend<ShownItem>();
  expectTypeOf<ShownItem>().toExtend<WatchedItem>();
});

test('it saves the fields of an avatar that the contract carries', () => {
  expectTypeOf<SavedAvatar['summary']>().toExtend<Omit<ShownAvatar['summary'], 'levelUps'>>();
  expectTypeOf<SavedAvatar['identity']>().toExtend<ShownAvatar['identity']>();
  expectTypeOf<SavedAvatar['play']>().toExtend<ShownAvatar['play']>();
  expectTypeOf<SavedAvatar['sent']>().toExtend<Omit<ShownAvatar['sent'], 'settledID'>>();
});

test('it saves no field of an avatar but its news that the contract lacks', () => {
  expectTypeOf<ShownAvatar['summary']>().toExtend<SavedAvatar['summary']>();
  expectTypeOf<ShownAvatar['identity']>().toExtend<SavedAvatar['identity']>();
  expectTypeOf<ShownAvatar['play']>().toExtend<SavedAvatar['play']>();
  expectTypeOf<ShownAvatar['sent']>().toExtend<Omit<SavedAvatar['sent'], 'news'>>();
});

test('it saves no optional field of an open stage that the contract lacks', () => {
  type Shown = Required<NonNullable<ShownAvatar['play']['openStage']>>;

  type Saved = Required<NonNullable<SavedAvatar['play']['openStage']>>;

  expectTypeOf<Shown>().toExtend<Saved>();
});
