import type { DeviceInputs, ShownItem } from '@vers/device-contract';

// What both ends of a link need of a port, so a program's lines can stand in for a MessagePort. A
// link that ends sends one close event.
export type LinkPort = Pick<MessagePort, 'addEventListener' | 'postMessage'>;

// the browser's locks, which every page and worker of one site share
export interface Locks {
  readonly request: (name: string, run: () => Promise<void>) => Promise<unknown>;
}

export type CallName = Exclude<keyof DeviceInputs, 'server' | 'watch'>;

export type CallArgs<Name extends CallName> = [DeviceInputs[Name]] extends [undefined | void]
  ? []
  : [input: DeviceInputs[Name]];

export type WatchCall = (
  input: DeviceInputs['watch'],
  signal?: AbortSignal,
) => AsyncGenerator<ShownItem>;
