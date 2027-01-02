import type {
  ContractRouterClient,
  InferContractRouterInputs,
  InferContractRouterOutputs,
} from '@orpc/contract';
import type { z } from 'zod';
import type { contract } from './contract';
import type { deviceRefusalSchema } from './device-refusal-schema';
import type { deviceStatusSchema } from './device-status-schema';
import type { frameSchema } from './frame-schema';
import type { savedAvatarSchema } from './saved-avatar-schema';

export type DeviceRefusal = z.output<typeof deviceRefusalSchema>;

export type ShownStatus = z.output<typeof deviceStatusSchema>;

export type ShownFrame = z.output<typeof frameSchema>;

export type ShownAvatar = z.output<typeof savedAvatarSchema>;

export type DeviceClient = ContractRouterClient<typeof contract>;

export type DeviceInputs = InferContractRouterInputs<typeof contract>;

export type DeviceOutputs = InferContractRouterOutputs<typeof contract>;

// what a screen may ask of a server, or of the local game in its place
export type ServerCalls = {
  readonly [Name in keyof DeviceInputs['server']]: (
    call: DeviceInputs['server'][Name],
  ) => Promise<DeviceOutputs['server'][Name]>;
};

export type ShownItem =
  DeviceOutputs['watch'] extends AsyncIterable<infer Item, unknown, unknown> ? Item : never;

export type FrameItem = Extract<ShownItem, { kind: 'frame' }>;

export type CallName = Exclude<keyof DeviceInputs, 'server' | 'watch'>;

export type CallArgs<Name extends CallName> = [DeviceInputs[Name]] extends [undefined | void]
  ? []
  : [input: DeviceInputs[Name]];

export type WatchCall = (
  input: DeviceInputs['watch'],
  signal?: AbortSignal,
) => AsyncGenerator<ShownItem>;

export type DeviceCalls = {
  readonly [Name in CallName]: (...args: CallArgs<Name>) => Promise<DeviceOutputs[Name]>;
} & {
  readonly watch: WatchCall;
};

export interface NoAnswer {
  readonly kind: 'no-answer';
}

// What the screens hold. A call whose device went away answers no-answer, and nothing sends it again.
export type DeviceLink = {
  readonly [Name in CallName]: (...args: CallArgs<Name>) => Promise<DeviceOutputs[Name] | NoAnswer>;
} & {
  // it ends with the device, and a new one waits for the next device
  readonly watch: WatchCall;
  readonly server: ServerCalls;
};

// the file is a Blob in every app. The rules' own code knows no such type
export type SaveDownload<File> =
  | { readonly kind: 'ready'; readonly file: File }
  | { readonly kind: 'refused' };

export type SaveLoad =
  | { readonly kind: 'loaded' }
  | {
      readonly kind: 'refused';
      readonly why: 'cannot-open' | 'damaged' | 'newer' | 'no-room' | 'not-a-save';
    };

// How the player of a completely offline game takes the save to another browser or app.
export interface LocalSave<File> {
  readonly download: () => Promise<SaveDownload<File>>;

  // the save that was there is gone after it, and the next start plays the new one
  readonly load: (file: File) => Promise<SaveLoad>;
}
