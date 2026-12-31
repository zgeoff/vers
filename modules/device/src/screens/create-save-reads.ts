import type { PlayPorts, SavedAvatar } from '../types';
import { buildShownAvatar } from './build-shown-avatar';
import { buildShownNodes } from './build-shown-nodes';
import { readSavedRules } from './read-saved-rules';
import type { ListedAvatar, PageCalls } from './types';

type SaveReads = Pick<
  PageCalls,
  'listAvatars' | 'readAvatar' | 'readMap' | 'readNotices' | 'readUnsent'
>;

type SavePorts = Pick<PlayPorts, 'rulesFiles' | 'session' | 'store'>;

// What a page reads from the save, for the account that is signed in. It works with the device
// stopped, such as when another tab plays.
export function createSaveReads(ports: SavePorts): SaveReads {
  return {
    listAvatars: async () => {
      const session = await ports.session.readSession();

      if (!session) {
        return [];
      }

      const avatars = await ports.store.readAvatars(session.accountID);

      return Promise.all(avatars.map((avatar) => readListed(ports, avatar)));
    },
    readAvatar: async (input) => {
      const avatar = await readOwned(ports, input.avatarID);

      if (!avatar) {
        return null;
      }

      const saved = await readSavedRules(ports, avatar);

      return buildShownAvatar(avatar, saved);
    },
    readMap: async (input) => {
      const avatar = await readOwned(ports, input.avatarID);

      if (!avatar) {
        return [];
      }

      const saved = await readSavedRules(ports, avatar);

      if (!saved) {
        return [];
      }

      const nodes = await ports.store.readNodes(input.avatarID);

      const known = nodes.map((found) => {
        const key = { kind: 'node', id: found.node.id } as const;

        return found.record === undefined
          ? found
          : { node: found.node, record: saved.rules.readRecord(key, found.record) };
      });

      return buildShownNodes(avatar.identity.mapSeed, known);
    },
    readNotices: async () => {
      const session = await ports.session.readSession();

      return session ? ports.store.readNotices(session.accountID) : [];
    },
    readUnsent: async () => {
      const session = await ports.session.readSession();

      return session
        ? ports.store.readUnsentSummary(session.accountID)
        : { fights: 0, playedMs: 0 };
    },
  };
}

export async function readOwned(ports: Pick<SavePorts, 'session' | 'store'>, avatarID: string) {
  const session = await ports.session.readSession();
  const avatar = await ports.store.readAvatar(avatarID);

  return avatar && avatar.identity.accountID === session?.accountID ? avatar : null;
}

async function readListed(ports: SavePorts, avatar: SavedAvatar): Promise<ListedAvatar> {
  const saved = await readSavedRules(ports, avatar);

  const identity = avatar.identity;
  const listed = { avatarID: identity.avatarID, name: identity.name, way: identity.way };

  if (!saved) {
    return { ...listed, level: null };
  }

  const core = avatar.play.core;
  const rules = saved.rules;
  const opened = core === null ? rules.createCore() : rules.readCore(core);

  return { ...listed, level: rules.pickLevel(opened) };
}
