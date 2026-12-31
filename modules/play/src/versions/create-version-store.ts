import type { ContentDocument } from '@vers/rules';
import { isContentDocument } from '@vers/rules/contract';
import type { SQLiteFile } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import { play } from '../storage/play';
import type { AddVersion, RulesSource, RulesVersion } from '../types';
import { measureGoodFor } from './measure-good-for';
import type { NextVersion, VersionHold } from './types';

type Answer = Awaited<ReturnType<AddVersion>>;

type PickedVersion = Extract<Answer, { kind: 'not-checked' | 'stale' | 'unchanged' }> | NextVersion;

export function createVersionStore(file: SQLiteFile, playFormat: number) {
  const contents = new Map<string, ContentDocument>();
  const rulesFiles = new Map<string, RulesSource>();

  const readRow = (number: number) =>
    file.read(play.selectFrom('play_rules_versions').selectAll().where('number', '=', number))[0] ??
    null;

  const readNewest = () =>
    file.read(
      play.selectFrom('play_rules_versions').selectAll().orderBy('number', 'desc').limit(1),
    )[0] ?? null;

  const readRulesFile = (hash: string) => {
    const saved = rulesFiles.get(hash);

    if (saved) {
      return saved;
    }

    const [row] = file.read(
      play.selectFrom('play_rules_files').selectAll().where('hash', '=', hash),
    );

    if (!row) {
      return null;
    }

    rulesFiles.set(hash, row);

    return row;
  };

  const readContent = (version: string) => {
    const saved = contents.get(version);

    if (saved) {
      return saved;
    }

    const [row] = file.read(
      play.selectFrom('play_contents').select('document').where('version', '=', version),
    );

    if (!row) {
      return null;
    }

    const document: unknown = JSON.parse(row.document);

    invariant(typeof document === 'object' && document && isContentDocument(document));

    contents.set(version, document);

    return document;
  };

  // null until the game holds a version that takes play
  const readLive = () => {
    const row = readNewest();

    return row?.play_format === playFormat ? row : null;
  };

  const buildVersion = (
    row: NonNullable<ReturnType<typeof readRow>>,
    hold: VersionHold,
    nowMs: number,
  ): RulesVersion => ({
    number: row.number,
    fileHash: row.file_hash,
    contentVersion: row.content_version,
    lowestAppNumber: row.lowest_app_number,
    goodForMs: row.play_format === playFormat ? measureGoodFor(row.replaced_at_ms, hold, nowMs) : 0,
  });

  const readNewestContent = () => {
    const newest = readNewest();

    return newest && readContent(newest.content_version);
  };

  return {
    playFormat,
    readContent,
    readNewestContent,
    readLive,

    // What the game's image adds at a start. A release adds each later file, so a restart never
    // takes a live game back to its image. A new PLAY_FORMAT leaves no live version, and the
    // published content stays.
    readFirst(image: Parameters<AddVersion>[0]): Parameters<AddVersion>[0] | null {
      if (readLive()) {
        return null;
      }

      return readNewest() ? { ...image, content: null } : image;
    },

    readRow,
    readRulesFile,

    readVersion(number: number, hold: VersionHold, nowMs: number) {
      const row = readRow(number);

      return row && buildVersion(row, hold, nowMs);
    },

    // The versions that a chain still takes play under, newest first. A chain never goes back to an
    // older version than its last entry's.
    readVersions(hold: VersionHold, tipVersion: number | null, nowMs: number) {
      return file
        .read(
          play
            .selectFrom('play_rules_versions')
            .selectAll()
            .where('play_format', '=', playFormat)
            .where('number', '>=', tipVersion ?? 0)
            .orderBy('number', 'desc'),
        )
        .map((row) => buildVersion(row, hold, nowMs))
        .filter((version) => version.goodForMs > 0);
    },

    readRules: (number: number) => {
      const row = readRow(number);
      const rulesFile = row && readRulesFile(row.file_hash);
      const content = row && readContent(row.content_version);

      invariant(rulesFile && content, 'Missing rules version');

      return { rulesFile, content };
    },

    readNext(input: Parameters<AddVersion>[0]): PickedVersion {
      const live = readLive();
      const newest = readNewest();

      if (input.checkedAgainst !== null && input.checkedAgainst !== live?.number) {
        return newest ? { kind: 'stale', live: newest.number } : { kind: 'not-checked' };
      }

      const content = input.content ?? (newest && readContent(newest.content_version));
      const fileHash = input.rulesFile?.hash ?? live?.file_hash;
      const saved = fileHash === undefined ? null : readRulesFile(fileHash);
      const source = input.rulesFile?.source ?? saved?.source;
      const lowestAppNumber = input.rulesFile?.results.lowestAppNumber ?? live?.lowest_app_number;

      if (
        !content ||
        fileHash === undefined ||
        source === undefined ||
        lowestAppNumber === undefined
      ) {
        return { kind: 'not-checked' };
      }

      const liveContent = live && readContent(live.content_version);

      if (
        live?.file_hash === fileHash &&
        live.lowest_app_number === lowestAppNumber &&
        liveContent &&
        isSameContent(liveContent, content)
      ) {
        return { kind: 'unchanged', number: live.number };
      }

      return { kind: 'next', fileHash, source, isNewFile: !saved, lowestAppNumber, content };
    },

    writeVersion(next: NextVersion, nowMs: number): Extract<Answer, { kind: 'added' }> {
      return file.run((tx) => {
        const newest = readNewest();
        const newestContent = newest && readContent(newest.content_version);
        const isKept = newestContent !== null && isSameContent(newestContent, next.content);
        const versions = tx.all(play.selectFrom('play_contents').select('version'));

        const contentVersion = isKept
          ? newestContent.contentVersion
          : String(Math.max(0, ...versions.map((row) => Number(row.version))) + 1);

        if (!isKept) {
          tx.all(
            play.insertInto('play_contents').values({
              version: contentVersion,
              document: JSON.stringify({ ...next.content, contentVersion }),
            }),
          );
        }

        if (next.isNewFile) {
          tx.all(
            play
              .insertInto('play_rules_files')
              .values({ hash: next.fileHash, source: next.source }),
          );
        }

        const number = (newest?.number ?? 0) + 1;

        tx.all(
          play
            .updateTable('play_rules_versions')
            .set({ replaced_at_ms: nowMs })
            .where('replaced_at_ms', 'is', null),
        );

        tx.all(
          play.insertInto('play_rules_versions').values({
            number,
            file_hash: next.fileHash,
            content_version: contentVersion,
            lowest_app_number: next.lowestAppNumber,
            play_format: playFormat,
            created_at_ms: nowMs,
            replaced_at_ms: null,
          }),
        );

        return { kind: 'added', number, contentVersion };
      });
    },

    readCounted: (name: string) =>
      readNewestContent()?.counted.find((row) => row.name === name) ?? null,
  };
}

// the game gives each document its number, so the number that came with it says nothing
function isSameContent(left: ContentDocument, right: ContentDocument) {
  const contentVersion = '';

  return (
    JSON.stringify({ ...left, contentVersion }) === JSON.stringify({ ...right, contentVersion })
  );
}
