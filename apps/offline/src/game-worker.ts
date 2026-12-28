import { gameShape } from '@vers/game-tables';
import { openSavedAccount } from '@vers/keys-saved';
import { createPageLink, randomBytes, systemClock } from '@vers/link-worker';
import { startGame } from '@vers/play';
import { trustingReplay } from '@vers/replay-trusting';
import { saveShape } from '@vers/save-tables';
import { yesSigner } from '@vers/signer-yes';
import { openBrowserFiles } from '@vers/sqlite-browser';
import { faucets } from './faucets.generated';
import { startFile } from './start-file';

declare const __REVISION__: string;
const ready = Promise.withResolvers<MessageEvent<{ accountID: string }>>();

globalThis.addEventListener(
  'message',
  (event: MessageEvent<{ accountID: string }>) => {
    ready.resolve(event);
  },
  { once: true },
);

const message = await ready.promise;

await startWorker(message);

async function startWorker(event: MessageEvent<{ accountID: string }>) {
  const [port] = event.ports;

  if (!port) {
    throw new Error('Missing page port');
  }

  const files = await openBrowserFiles('foundation/game');

  const file = startFile(files, gameShape);
  const keys = openSavedAccount(startFile(files, saveShape), randomBytes);
  const link = createPageLink(port, 'game', keys.accountID, __REVISION__);

  await startGame({
    link,
    file,
    keys,
    signer: yesSigner,
    replay: trustingReplay,
    random: randomBytes,
    limits: faucets,
    dayLimitMs: null,
    clock: systemClock,
  });
}
