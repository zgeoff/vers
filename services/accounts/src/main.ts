import { startAccounts } from '@vers/accounts';
import { accountsShape } from '@vers/accounts-tables';
import { unbuilt } from '@vers/caller';
import { createPeerCall, runService, startListener } from '@vers/link-http';
import type { Boot } from '@vers/link-http';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';

export function main(boot: Boot) {
  const settings = boot.settings;

  boot.beginStep?.('file');
  const opened = openFile((boot.openEngine ?? openBunEngine)(settings.file), accountsShape);

  if (opened.kind !== 'opened') {
    throw new Error(`file ${opened.kind}`);
  }

  return startListener(
    boot,
    (link) =>
      startAccounts({
        link,
        file: opened.file,
        clock: boot.clock,
        game: { readAccountID: createPeerCall(boot, 'game', 'readAccountID') },
        keys: {
          get token() {
            return unbuilt();
          },
          get yes() {
            return unbuilt();
          },
        },
        passwords: { hash: unbuilt, check: unbuilt },
        mail: { send: unbuilt },
        random: (byteCount) => crypto.getRandomValues(new Uint8Array(byteCount)),
      }),
    opened.file,
  );
}

if (import.meta.main) {
  await runService('accounts', main);
}
