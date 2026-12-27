import { unbuilt } from '@vers/caller';
import { gameShape } from '@vers/game-tables';
import { createPeerCall, runService, startListener } from '@vers/link-http';
import type { Boot } from '@vers/link-http';
import { startGame } from '@vers/play';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { faucets } from './faucets.generated';

export function main(boot: Boot) {
  const settings = boot.settings;

  boot.beginStep?.('file');
  const opened = openFile(openBunEngine(settings.file), gameShape);

  if (opened.kind !== 'opened') {
    throw new Error(`file ${opened.kind}`);
  }

  return startListener(
    boot,
    (link) =>
      startGame({
        link,
        file: opened.file,
        keys: {
          readStageKey: createPeerCall(boot, 'keys', 'readStageKey'),
          readNodeKey: createPeerCall(boot, 'keys', 'readNodeKey'),
          readCraftKey: createPeerCall(boot, 'keys', 'readCraftKey'),
        },
        replay: {
          play: createPeerCall(boot, 'replay', 'play'),
          playChains: createPeerCall(boot, 'replay', 'playChains'),
        },
        signer: { isSigned: unbuilt },
        limits: faucets,
        dayLimitMs: 86_400_000,
        clock: boot.clock,
        random: (byteCount) => crypto.getRandomValues(new Uint8Array(byteCount)),
      }),
    opened.file,
  );
}

if (import.meta.main) {
  await runService('game', main);
}
