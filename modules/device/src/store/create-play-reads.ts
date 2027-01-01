import { collectRows } from '../collect-rows';
import { countLost } from '../sign-in/count-lost';
import type { PlayRead, PlayRows, PlayScope, PlayStorage, PlayStore } from '../types';
import { buildFightsRead } from './build-fights-read';
import { buildPlaceSelection } from './build-place-selection';
import { collectUnsent } from './collect-unsent';
import { ACCOUNTS, AVATARS, META } from './constants';
import { findAccount } from './find-account';
import { findAvatar } from './find-avatar';
import { formatRowKey } from './format-row-key';
import { hasStored } from './has-stored';
import { isRightDue } from './is-right-due';
import { pickMeta } from './pick-meta';
import { pickPlace } from './pick-place';
import { pickRows } from './pick-rows';
import type { StoreWriter } from './types';

type PlayReads = Pick<
  PlayStore,
  | 'probeLinksAfter'
  | 'hasStored'
  | 'readAccount'
  | 'readAvatar'
  | 'readAvatars'
  | 'readContent'
  | 'readDueRights'
  | 'readEntries'
  | 'readFacts'
  | 'readNodes'
  | 'readNotices'
  | 'readRecords'
  | 'readRights'
  | 'readSteps'
  | 'readUnsent'
  | 'readUnsentFights'
  | 'readUnsentSummary'
>;

export function createPlayReads(storage: PlayStorage, writer: StoreWriter): PlayReads {
  const readChain = async <Value>(first: PlayRead<Value>) => {
    await writer.waitForClaim();

    return storage.read(first);
  };

  const read = <Value>(scope: PlayScope, pick: (rows: PlayRows) => Value) =>
    readChain({ scope, visit: (rows) => ({ value: pick(rows) }) });

  const probeStored: PlayStore['hasStored'] = (target) => {
    const avatarID = target.identity.avatarID;
    const linkID = target.play.lastLinkID;

    return read(
      [META, { table: 'avatar', ids: [[avatarID]] }, buildPlaceSelection(avatarID, [linkID])],
      (rows) => {
        const row = findAvatar(rows, avatarID);
        const meta = pickMeta(rows);

        return (
          row !== undefined &&
          meta !== undefined &&
          writer.isCurrent() &&
          writer.isNamed(meta) &&
          writer.owns(target.identity.accountID) &&
          hasStored(row, target, pickPlace(rows, row, linkID))
        );
      },
    );
  };

  return {
    readAccount: (id) => read([ACCOUNTS], (rows) => findAccount(rows, id)),
    readAvatar: (id) =>
      read([{ table: 'avatar', ids: [[id]] }], (rows) => findAvatar(rows, id)?.avatar),
    readAvatars: (id) => read([AVATARS], (rows) => collectRows(rows, id).map((row) => row.avatar)),
    readNotices: (id) =>
      read([{ table: 'notice', under: [] }], (rows) =>
        pickRows(rows, 'notice')
          .map((row) => row.value)
          .filter((notice) => notice.accountID === id),
      ),
    readContent: (id) =>
      read([{ table: 'content', ids: [[id]] }], (rows) => pickRows(rows, 'content')[0]?.value),
    readEntries: (id, positions) =>
      read([{ table: 'link', ids: positions.map((position) => [id, position] as const) }], (rows) =>
        pickRows(rows, 'link').flatMap((row) =>
          row.value.link.kind === 'entry' ? [row.value.link.entry] : [],
        ),
      ),
    readSteps: (id, entryID) =>
      read(
        [
          { table: 'avatar', ids: [[id]] },
          { table: 'step', under: [id] },
        ],
        (rows) =>
          findAvatar(rows, id)?.avatar.play.openStage?.entryID === entryID
            ? pickRows(rows, 'step').map((step) => step.value)
            : [],
      ),
    hasStored: probeStored,
    probeLinksAfter: (id, linkID) =>
      read([{ table: 'avatar', ids: [[id]] }, buildPlaceSelection(id, [linkID])], (rows) => {
        const row = findAvatar(rows, id);
        const place = row ? pickPlace(rows, row, linkID) : null;

        return row !== undefined && place !== null && place.position + 1 >= row.firstLink;
      }),
    readUnsent: (id) =>
      readChain({
        scope: [{ table: 'avatar', ids: [[id]] }],
        visit: (rows) => {
          const row = findAvatar(rows, id);

          if (!row || row.avatar.sent.endedBy !== null) {
            return { value: [] };
          }

          return {
            next: {
              scope: [{ table: 'link', under: [id], after: row.stored.position, limit: 500 }],
              visit: (links) => ({ value: collectUnsent(links) }),
            },
          };
        },
      }),
    readUnsentFights: (id) =>
      readChain({
        scope: [{ table: 'avatar', ids: [[id]] }],
        visit: (rows) => {
          const found = pickRows(rows, 'avatar').map((row) => row.value);

          return { next: buildFightsRead(found) };
        },
      }),
    readUnsentSummary: async (id) => {
      const fights = await readChain({
        scope: [AVATARS],
        visit: (rows) => ({ next: buildFightsRead(collectRows(rows, id)) }),
      });

      return countLost(fights);
    },
    readFacts: async (id, keys) => {
      const ids = keys.map((key) => [id, formatRowKey(key)] as const);

      const rows = await read([{ table: 'fact', ids }], (found) => pickRows(found, 'fact'));

      return { read: (key) => structuredClone(findValue(rows, formatRowKey(key))) };
    },
    readNodes: (id) =>
      read(
        [
          { table: 'fact', under: [id] },
          { table: 'record', under: [id] },
        ],
        (rows) => {
          const records = new Map(pickRows(rows, 'record').map((row) => [row.id[1], row.value]));

          return pickRows(rows, 'fact')
            .map((row) => row.value)
            .filter((fact) => fact.kind === 'revealed-node')
            .map((node) => ({
              node,
              record: records.get(formatRowKey({ kind: 'node', id: node.id })),
            }));
        },
      ),
    readRights: (id) =>
      read([{ table: 'avatar', ids: [[id]] }], (rows) => findAvatar(rows, id)?.rights ?? []),
    readDueRights: (id) =>
      read([{ table: 'avatar', ids: [[id]] }], (rows) => {
        const row = findAvatar(rows, id);

        return row?.rights.filter((right) => isRightDue(right, row.stored.position)) ?? [];
      }),
    readRecords: async (id, keys) => {
      const ids = keys.map((key) => [id, formatRowKey(key)] as const);

      const rows = await read([{ table: 'record', ids }], (found) => pickRows(found, 'record'));

      return { read: (key) => structuredClone(findValue(rows, formatRowKey(key))) };
    },
  };
}

interface KeyedRow<Value> {
  readonly id: readonly [string, string];
  readonly value: Value;
}

function findValue<Value>(rows: ReadonlyArray<KeyedRow<Value>>, id: string) {
  return rows.find((row) => row.id[1] === id)?.value;
}
