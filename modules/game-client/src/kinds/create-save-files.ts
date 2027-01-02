import type { LocalSave } from '@vers/device-contract';
import type { Clock } from '@zgeoff/std';
import type { Play } from '../device/types';
import { createSaveLoader } from './create-save-loader';

interface SaveFilesParts extends Omit<Parameters<typeof createSaveLoader>[0], 'load'> {
  readonly clock: Pick<Clock, 'now'>;
  readonly save: LocalSave<Blob>;
  readonly writeDownload: (name: string, file: Blob) => void;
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
    load: createSaveLoader({
      load: parts.save.load,
      forgetAvatar: parts.forgetAvatar,
      openPage: parts.openPage,
    }),
  };
}
