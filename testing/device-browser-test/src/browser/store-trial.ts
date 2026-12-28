import { breakAbort } from './break-abort';
import { createHeldOpen } from './create-held-open';
import { createHeldSave } from './create-held-save';
import { probeDatabase } from './probe-database';
import { readDatabase } from './read-database';
import { runAbortedRead } from './run-aborted-read';
import { runCase } from './run-case';
import { runFailedSave } from './run-failed-save';
import { runLargeSave } from './run-large-save';
import { runOwnerClose } from './run-owner-close';
import { runUpgrade } from './run-upgrade';
import { runWatchedSave } from './run-watched-save';
import { writeAccount } from './write-account';

Object.assign(globalThis, {
  storeTrial: {
    breakAbort,
    heldOpen: createHeldOpen(),
    heldSave: createHeldSave(),
    probeDatabase,
    readDatabase,
    runAbortedRead,
    runCase,
    runFailedSave,
    runLargeSave,
    runOwnerClose,
    runUpgrade,
    runWatchedSave,
    writeAccount,
  },
});
