import { openBrowserFiles } from '@vers/sqlite-browser';
import { z } from 'zod';
import { openTrial } from '../open-trial';

const request = z.object({ id: z.uuid(), action: z.enum(['arm', 'recover', 'background']) });
const params = request.parse(Object.fromEntries(new URL(location.href).searchParams));
const id = params.id;
const action = params.action;
const folder = action === 'background' ? 'background' : 'kill';

const files = await openBrowserFiles(`trial-${id}/${folder}`);

const engine = files.open('trial.db');
const trial = openTrial(engine, id);

if (action === 'recover') {
  postMessage(trial.verify());

  files.close();
} else if (action === 'background') {
  const receipt = trial.write();

  globalThis.addEventListener(
    'message',
    () => {
      postMessage(trial.verify());

      files.close();
    },
    { once: true },
  );

  postMessage(receipt);
} else {
  if (!globalThis.crossOriginIsolated || typeof SharedArrayBuffer === 'undefined') {
    throw new Error('Serve the trial with COOP and COEP headers');
  }

  trial.arm((receipt) => {
    postMessage(receipt);
  });
}
