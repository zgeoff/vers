import { writeBrowserSession } from '@vers/device-browser';
import { connectDevice, openWorkerPort } from '@vers/link-worker';
import { createTestPage } from '../../pages/create-test-page';
import type { SaveCalls } from '../../types';
import { SAVE } from './constants';
import { saveRows } from './save-rows';

const search = new URLSearchParams(location.search);

const kind = search.get('worker');

// a shared worker is shared by the pages that name the same file, so another build has its own
const script = `/device-worker.js?build=${search.get('build')}`;
let own: Worker | null = null;

const save: SaveCalls = {
  readRows: saveRows.readRows,
  writeRow: saveRows.writeRow,
  eraseStorage: saveRows.eraseRows,
  signInAs: (accountID) => writeBrowserSession(SAVE, accountID),
};

Object.assign(globalThis, {
  suiteSave: save,

  // the page for the save alone has no device
  suiteDevice: kind === null ? null : createTestPage(connectDevice(openPort)),
  killSuiteWorker: () => {
    own?.terminate();
  },
});

function openPort() {
  if (kind === 'shared') {
    return openWorkerPort(new SharedWorker(script, { type: 'module' }), navigator.locks);
  }

  own = new Worker(script, { type: 'module' });

  return openWorkerPort(own, navigator.locks);
}
