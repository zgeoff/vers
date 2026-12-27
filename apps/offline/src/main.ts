import { screens } from '@vers/web/screens';

const status = document.querySelector('output');

if (!status) {
  throw new Error('Missing status');
}

const registration = await navigator.serviceWorker.register('./service-worker.js');

await navigator.serviceWorker.ready;

if (!registration.active) {
  throw new Error('Cache unavailable');
}

const accountID = crypto.randomUUID();

await Promise.all([connect('game'), connect('features')]);

status.textContent = 'Game and features ready';

for (const name of Object.keys(screens)) {
  document.body.append(name);
}

function connect(service: string) {
  const worker = new Worker(`./${service}-worker.js`, { type: 'module' });
  const channel = new MessageChannel();

  return new Promise<void>((resolve, reject) => {
    worker.addEventListener('error', reject);

    channel.port1.addEventListener('message', (event: MessageEvent<{ service: string }>) => {
      if (event.data.service === service) {
        resolve();
      }
    });

    channel.port1.start();
    worker.postMessage({ accountID }, [channel.port2]);
    channel.port1.postMessage({ kind: 'health' });
  });
}
