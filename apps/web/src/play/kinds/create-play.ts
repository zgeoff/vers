import type { Play, PlayKind } from '@vers/game-client/game';
import type { Clock } from '@zgeoff/std';
import { createAvatarChoice } from '../create-avatar-choice';
import { createHandedAvatar } from './create-handed-avatar';
import { createKnownAvatars } from './create-known-avatars';
import { writePlayKind } from './write-play-kind';

interface PlayParts {
  readonly kind: PlayKind;
  readonly local: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>;
  readonly session: Pick<Storage, 'getItem' | 'removeItem' | 'setItem'>;
  readonly clock: Pick<Clock, 'now'>;
  readonly canPlayOffline: boolean;
  readonly localSave: Play['localSave'];
  readonly trouble: Play['trouble'];

  // loads another page of the game, by its path
  readonly openPage: (path: string) => void;
}

// How the game moves between an account's avatars and the completely offline ones. Each page plays
// one kind for as long as it is open.
export function createPlay(parts: PlayParts): Play {
  const known = createKnownAvatars(parts.local);
  const handed = createHandedAvatar(parts.session, parts.clock);
  const otherKind = parts.kind === 'account' ? 'offline' : 'account';
  const others = known.read(otherKind);

  return {
    kind: parts.kind,
    others,
    writeKnown: (avatars) => {
      known.write(parts.kind, avatars);
    },
    openOther: (avatarID) => {
      writePlayKind(parts.local, otherKind);

      if (avatarID !== null) {
        createAvatarChoice(parts.local, otherKind).write(avatarID);

        parts.openPage('/play/explore');

        return;
      }

      const hasNone = otherKind === 'offline' && others.length === 0;
      const path = hasNone ? '/play/avatars/create' : '/play/avatars';

      parts.openPage(path);
    },
    createOther: (avatar) => {
      handed.write(avatar);

      writePlayKind(parts.local, otherKind);

      parts.openPage('/play/avatars/create');
    },
    takeNewAvatar: handed.take,
    canPlayOffline: parts.canPlayOffline,
    localSave: parts.localSave,
    trouble: parts.trouble,
  };
}
