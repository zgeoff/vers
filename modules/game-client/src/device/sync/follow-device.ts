import type { DeviceLink, ShownItem } from '@vers/device-contract';

interface FollowOptions {
  readonly device: Pick<DeviceLink, 'watch'>;

  // a page with no avatar still watches, for the device's status
  readonly avatarID: string | null;

  // a watch begins, the first one or one on the next device after the last went away
  readonly onStart: () => void;
  readonly onItem: (item: ShownItem) => void;
  readonly signal: AbortSignal;
}

// Watches the avatar until the signal, and again each time that the device goes away.
export async function followDevice(options: FollowOptions): Promise<void> {
  const signal = options.signal;

  while (!signal.aborted) {
    options.onStart();

    for await (const item of options.device.watch({ avatarID: options.avatarID }, signal)) {
      options.onItem(item);
    }
  }
}
