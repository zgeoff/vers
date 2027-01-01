import { runService } from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { reportUnexpectedError, startTelemetry } from '@vers/telemetry-otel';
import invariant from 'tiny-invariant';
import { loadPlayerKeys } from './services/load-player-keys';
import { loadUserKeys } from './session/load-user-keys';
import { startAccounts } from './start-accounts';
import { accountsShape } from './tables';

export async function main(boot: Boot) {
  const settings = boot.settings.accounts;

  invariant(settings, 'the accounts service reads its own settings');

  // first, because the last release can't read the file once this one has opened it
  boot.beginStep?.('keys');

  const playerKeys = await loadPlayerKeys(settings);
  const userKeys = await loadUserKeys(settings);

  boot.beginStep?.('file');
  const opened = openFile((boot.openEngine ?? openBunEngine)(boot.settings.file), accountsShape);

  if (opened.kind !== 'opened') {
    throw new Error(`file ${opened.kind}`);
  }

  return startAccounts(boot, { settings, file: opened.file, playerKeys, userKeys });
}

if (import.meta.main) {
  await runService('accounts', main, startTelemetry, reportUnexpectedError);
}
