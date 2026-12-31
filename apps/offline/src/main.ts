import { screens } from '@vers/game-client/screens';
import { formatWorkerStates } from './page/format-worker-states';
import { startWorkers } from './page/start-workers';

const status = document.querySelector('output');

if (!status) {
  throw new Error('Missing status');
}

const registration = await navigator.serviceWorker.register('./service-worker.js');

await navigator.serviceWorker.ready;

if (!registration.active) {
  throw new Error('Cache unavailable');
}

await startWorkers(
  (service) => new Worker(`./${service}-worker.js`, { type: 'module' }),
  (states) => {
    status.textContent = formatWorkerStates(states);
  },
);

for (const name of Object.keys(screens)) {
  document.body.append(name);
}
