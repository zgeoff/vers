import type {
  ContractRouterClient,
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from '@orpc/contract';
import type { z } from 'zod';
import type { contract } from './contract';
import type { deviceStatusSchema } from './device-status-schema';
import type { frameSchema } from './frame-schema';
import type { savedAvatarSchema } from './saved-avatar-schema';

export type ShownStatus = z.output<typeof deviceStatusSchema>;

export type ShownFrame = z.output<typeof frameSchema>;

export type ShownAvatar = z.output<typeof savedAvatarSchema>;

export type DeviceClient = ContractRouterClient<typeof contract>;

export type DeviceInputs = InferContractRouterInputs<typeof contract>;

export type DeviceOutputs = InferContractRouterOutputs<typeof contract>;

// what a screen may ask of a server, or of the local game in its place
export type ServerCalls = {
  readonly [Name in keyof DeviceInputs['server']]: [DeviceInputs['server'][Name]] extends [
    undefined | void,
  ]
    ? () => Promise<DeviceOutputs['server'][Name]>
    : (input: DeviceInputs['server'][Name]) => Promise<DeviceOutputs['server'][Name]>;
};

export type ShownItem =
  DeviceOutputs['watch'] extends AsyncIterable<infer Item, unknown, unknown> ? Item : never;
