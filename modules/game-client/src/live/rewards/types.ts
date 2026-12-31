import type { DeviceOutputs } from '@vers/device-contract';

type RewardsAnswer = Extract<DeviceOutputs['server']['readRewards'], { kind: 'answered' }>['value'];

export type PaidReward = Extract<RewardsAnswer, { kind: 'page' }>['rewards'][number];

export type Titles = NonNullable<DeviceOutputs['readContent']>['titles'];
