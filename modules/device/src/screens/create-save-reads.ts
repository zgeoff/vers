import type { PlayPorts, SavedAvatar } from '../types';
import { buildShownAvatar } from './build-shown-avatar';
import { buildShownContent } from './build-shown-content';
import { buildShownNodes } from './build-shown-nodes';
import { readLevelUps } from './read-level-ups';
import { readOwned } from './read-owned';
import { readSavedGear } from './read-saved-gear';
import { readSavedRules } from './read-saved-rules';
import type { ListedAvatar, PageCalls } from './types';

type SaveReads = Pick<
  PageCalls,
  'listAvatars' | 'readAvatar' | 'readContent' | 'readMap' | 'readNotices' | 'readUnsent'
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
      const next = await readNextRules(ports, avatar);
      const gear = await readSavedGear(ports.store, input.avatarID);
      const levelUps = await readLevelUps(ports.store, avatar, saved);

      return buildShownAvatar(avatar, { gear, next: next ?? saved, levelUps });
    },
    readContent: async (input) => {
      const avatar = await readOwned(ports, input.avatarID);

      if (!avatar) {
        return null;
      }

      const saved = await readSavedRules(ports, avatar);

      if (!saved) {
        return null;
      }

      const next = await readNextRules(ports, avatar);

      return buildShownContent(saved.content, next?.content ?? saved.content);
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

      if (!session) {
        return { accountID: null, fights: 0, playedMs: 0 };
      }

      const unsent = await ports.store.readUnsentSummary(session.accountID);

      return { accountID: session.accountID, ...unsent };
    },
  };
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

// the next fight starts on the newest rules, whatever an open fight runs on
function readNextRules(ports: SavePorts, avatar: SavedAvatar) {
  return readSavedRules(ports, { ...avatar, play: { ...avatar.play, openStage: null } });
}
