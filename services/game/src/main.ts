import { startGame } from '@vers/play';
import { gameShape } from '@vers/play/tables';
import { createPeerCall, runService, startListener } from '@vers/service-http';
import type { Boot } from '@vers/service-http';
import { openFile } from '@vers/sqlite';
import { openBunEngine } from '@vers/sqlite-bun';
import { statNames } from '@vers/stats/names';
import { image } from '../tmp/image';
import { createConsentVerifier } from './create-consent-verifier';
import { faucets } from './faucets.generated';

export function main(boot: Boot, random = secureRandom) {
  const settings = boot.settings;
  const signer = createConsentVerifier(settings.publicKeys.yeses);

  boot.beginStep?.('file');
  const opened = openFile((boot.openEngine ?? openBunEngine)(settings.file), gameShape);

  if (opened.kind !== 'opened') {
    throw new Error(`file ${opened.kind}`);
  }

  return startListener(
    boot,
    async (link) => {
      const game = await startGame({
        link,
        file: opened.file,
        keys: {
          readStageKey: createPeerCall(boot, 'keys', 'readStageKey'),
          readNodeKey: createPeerCall(boot, 'keys', 'readNodeKey'),
          readCraftKey: createPeerCall(boot, 'keys', 'readCraftKey'),
        },
        replay: {
          fightsAtOnce: settings.fightsAtOnce,
          play: createPeerCall(boot, 'replay', 'play', statNames),
          playChains: createPeerCall(boot, 'replay', 'playChains'),
        },
        signer,
        limits: faucets,
        dayLimitMs: null,
        clock: boot.clock,
        random,
      });

      try {
        const result = await game.addVersion(image);

        if (result.kind === 'chain-differs') {
          throw new Error(`Rules differ on ${result.chain}`);
        }

        return game;
      } catch (error) {
        await game.stop();

        throw error;
      }
    },
    opened.file,
  );
}

function secureRandom(byteCount: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(byteCount));
}

if (import.meta.main) {
  await runService('game', main);
}
