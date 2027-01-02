import type { LocalSave } from '@vers/device-contract';

type Load = LocalSave<Blob>['load'];

interface SaveLoaderParts {
  readonly load: Load;

  // forgets the avatar that was chosen in the replaced save
  readonly forgetAvatar: () => void;

  // loads another page of the game, by its path
  readonly openPage: (path: string) => void;
}

// Puts a save in place of the one that plays, and opens a page on its avatars.
export function createSaveLoader(parts: SaveLoaderParts): Load {
  return async (file) => {
    const answer = await parts.load(file);

    if (answer.kind === 'loaded') {
      parts.forgetAvatar();
      parts.openPage('/play/avatars');
    }

    return answer;
  };
}
