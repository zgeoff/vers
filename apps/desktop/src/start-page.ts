import type { ShownItem } from '@vers/device-contract';
import { connectDevice, openWindowPort } from '@vers/link-worker';
import { createBackgroundWork, systemClock } from '@zgeoff/std';

// what Tauri puts on the page's window
declare global {
  var __TAURI__: {
    readonly core: {
      readonly Channel: new (onMessage: (line: string | null) => void) => object;
      readonly invoke: (command: string, input: Readonly<Record<string, unknown>>) => Promise<void>;
    };
  };
}

const RETRY_MS = 250;
const tauri = globalThis.__TAURI__.core;

const device = connectDevice(() =>
  openWindowPort({
    connect: (onLine) => tauri.invoke('connect', { output: new tauri.Channel(onLine) }),
    send: (line) => tauri.invoke('send', { line }),
  }),
);

const background = createBackgroundWork({
  onError: (error) => {
    writeText('doing', String(error));
  },
});

background.run('show the game', showGame);

// what the device does, and how far its fight is, until the window closes
async function showGame() {
  for (;;) {
    const avatars = await device.listAvatars();

    const first = 'kind' in avatars ? undefined : avatars[0];

    if (first) {
      for await (const item of device.watch({ avatarID: first.avatarID })) {
        showItem(item);
      }
    } else {
      await systemClock.sleep(RETRY_MS);
    }
  }
}

function showItem(item: ShownItem) {
  if (item.kind === 'status') {
    writeText('doing', item.status.doing.kind);
  }

  if (item.kind === 'frame') {
    writeText('fight', `${item.stageID} at ${item.frame.atMs} ms`);
  }
}

function writeText(id: string, text: string) {
  const element = document.querySelector(`#${id}`);

  if (element) {
    element.textContent = text;
  }
}
