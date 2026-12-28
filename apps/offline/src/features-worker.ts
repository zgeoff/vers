import { unbuiltGame } from '@vers/caller';
import { startFeatures } from '@vers/feature';
import { featuresShape } from '@vers/features-tables';
import { createPageLink, systemClock } from '@vers/link-worker';
import { openBrowserFiles } from '@vers/sqlite-browser';
import { soloFeatures } from './features.generated';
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

  const files = await openBrowserFiles('foundation/features');

  const file = startFile(files, featuresShape);
  const link = createPageLink(port, 'features', event.data.accountID, __REVISION__);

  await startFeatures({
    link,
    file,
    features: soloFeatures,
    clock: systemClock,
    game: unbuiltGame,
  });
}
