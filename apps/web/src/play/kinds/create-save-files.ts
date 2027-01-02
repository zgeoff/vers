import type { LocalSave } from '@vers/device-contract';
import type { Play } from '@vers/game-client/game';
import type { Clock } from '@zgeoff/std';

interface SaveFilesParts {
  readonly clock: Pick<Clock, 'now'>;
  readonly save: LocalSave<Blob>;
  readonly writeDownload: (name: string, file: Blob) => void;

  // forgets the avatar that was chosen in the replaced save
  readonly forgetAvatar: () => void;

  // loads another page of the game, by its path
  readonly openPage: (path: string) => void;
}

// The player's side of a save: a file in the browser's downloads, and a page that opens what was
// loaded.
export function createSaveFiles(parts: SaveFilesParts): NonNullable<Play['localSave']> {
  return {
    download: async () => {
      const answer = await parts.save.download();

      if (answer.kind === 'refused') {
        return false;
      }

      const day = new Date(parts.clock.now()).toISOString().slice(0, 10);

      parts.writeDownload(`vers-${day}.save`, answer.file);

      return true;
    },
    load: async (file) => {
      const answer = await parts.save.load(file);

      if (answer.kind === 'loaded') {
        parts.forgetAvatar();
        parts.openPage('/play/avatars');
      }

      return answer;
    },
  };
}
