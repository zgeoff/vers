import type { ShownItem } from '@vers/device-contract';
import type { DeviceLink } from '@vers/link-worker';
import { createBackgroundWork } from '@zgeoff/std';
import type { PageDevice } from '../types';

// A test's page over the link that a screen has. Its watch starts again when the device does.
export function createTestPage(link: DeviceLink): PageDevice {
  const items: Array<ShownItem> = [];
  const background = createBackgroundWork({ onError: console.error });

  const follow = async (avatarID: string) => {
    for (;;) {
      for await (const item of link.watch({ avatarID })) {
        items.push(item);
      }
    }
  };

  return {
    ...link,
    startWatch: (avatarID) => {
      background.run('watch the avatar', () => follow(avatarID));

      return Promise.resolve();
    },
    readItems: () => Promise.resolve(items),
  };
}
