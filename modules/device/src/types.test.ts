import { expectTypeOf, test } from 'bun:test';
import type { DeviceRefusal, ShownFrame } from '@vers/device-contract';
import type { RefusalReason, Rules } from '@vers/rules';

type Stage = ReturnType<Rules['createStage']>;

type Snapshot = ReturnType<Stage['readSnapshot']>;

test('it shows each field of a fight that the contract carries, and no other', () => {
  expectTypeOf<Snapshot>().toExtend<ShownFrame>();
  expectTypeOf<ShownFrame>().toExtend<Snapshot>();
});

test('it can tell a page of each reason that the rules refuse for', () => {
  expectTypeOf<RefusalReason>().toExtend<DeviceRefusal>();
});
