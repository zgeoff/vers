import { expect, mock, test } from 'bun:test';
import type { DeviceInputs, DeviceOutputs } from '@vers/device-contract';
import { buildMockFightingAvatar } from '../../test-utils/build-mock-fighting-avatar';
import { runLeave } from './run-leave';

test('it tries again when the fight that it left has just ended', async () => {
  const leaveStage = mock((_: DeviceInputs['leaveStage']) =>
    Promise.resolve<DeviceOutputs['leaveStage']>({ kind: 'written' }),
  );

  const readAvatar = mock(() => Promise.resolve(buildMockFightingAvatar()));

  leaveStage.mockResolvedValueOnce({ kind: 'refused', reason: 'another-fight-is-open' });
  readAvatar.mockResolvedValueOnce(buildMockFightingAvatar());
  readAvatar.mockResolvedValueOnce(buildMockFightingAvatar({ openStage: null }));

  await runLeave({ leaveStage, readAvatar }, 'sage', '0_0');

  expect(leaveStage.mock.calls).toStrictEqual([
    [{ avatarID: 'sage', stageID: '0_0:0:0' }],
    [{ avatarID: 'sage', stageID: '0_0' }],
  ]);
});

// 63
test('it leaves alone a run that another tab has started on another node', async () => {
  const leaveStage = mock(() => Promise.resolve({ kind: 'written' } as const));

  await runLeave(
    { leaveStage, readAvatar: () => Promise.resolve(buildMockFightingAvatar()) },
    'sage',
    '1_0',
  );

  expect(leaveStage).not.toHaveBeenCalled();
});
