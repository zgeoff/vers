import { createGameLink, randomBytes, systemClock } from '@vers/link-worker';
import { createTrustingReplay, startLocalGame } from '@vers/local-game';
import { image } from '@vers/local-game/image';
import { playerCalls } from '@vers/local-game/player-calls';
import { loadSave, makeCopy } from '@vers/local-game/save';
import type { SaveFolders, SavedFile } from '@vers/local-game/save';
import type { BrowserFiles } from '@vers/sqlite-browser';
import { z } from 'zod';
import { importRules } from './import-rules';

interface OfflineGameParts {
  readonly files: Pick<BrowserFiles, 'open' | 'readBytes'>;
  readonly folders: SaveFolders;
  readonly pagePort: MessagePort;
  readonly release: string;
}

const bytes = z.instanceof(Uint8Array);
const file = z.instanceof(Blob);

export function startOfflineGame(parts: OfflineGameParts) {
  const replay = createTrustingReplay(importRules);
  const folders = parts.folders;

  const readFile = (name: SavedFile['name']): SavedFile => ({
    name,
    bytes: Uint8Array.from(parts.files.readBytes(name)),
  });

  return startLocalGame({
    files: parts.files,
    createLink: (accountID) =>
      createGameLink({
        pagePort: parts.pagePort,
        accountID,
        release: parts.release,
        playerCalls,
        saveCalls: {
          // the device has read the features by now, so no quest in them is ahead of the game
          makeCopy: (sent) =>
            makeCopy({ folders, clock: systemClock, random: randomBytes, replay }, [
              { name: 'features.db', bytes: Uint8Array.from(bytes.parse(sent)) },
              readFile('game.db'),
              readFile('save.db'),
            ]),
          loadSave: (sent) =>
            loadSave(
              { folders, image, clock: systemClock, random: randomBytes, replay },
              file.parse(sent),
            ),
        },
      }),
    image,
    replay,
    random: randomBytes,
    clock: systemClock,
    reportError: (error) => {
      console.error(error);
    },
  });
}
