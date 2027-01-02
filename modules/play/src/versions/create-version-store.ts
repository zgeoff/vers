import type { ContentDocument } from '@vers/rules';
import { isContentDocument } from '@vers/rules/contract';
import type { SQLiteFile, Tx } from '@vers/sqlite';
import invariant from 'tiny-invariant';
import { play } from '../storage/play';
import type { AddVersion, ContentInput, RulesSource, RulesVersion } from '../types';
import { measureGoodFor } from './measure-good-for';
import { mergeContent } from './merge-content';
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

    // a downloaded save keeps the row of a file that it left out
    const [row] = file.read(
      play
        .selectFrom('play_rules_files')
        .selectAll()
        .where('hash', '=', hash)
        .where('source', '!=', ''),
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

    const document = parseDocument(row.document);

    contents.set(version, document);

    return document;
  };

  const readReleased = () => {
    const [row] = file.read(play.selectFrom('play_released_content').select('document'));

    return row ? parseDocument(row.document) : null;
  };

  // the content that an input puts live
  const resolveContent = (input: ContentInput | null): ContentDocument | null => {
    const live = readNewestContent();

    if (!input || !live) {
      return input?.document ?? live;
    }

    if (input.kind === 'published') {
      return input.document;
    }

    const base = readReleased();

    invariant(base, 'Expected the content of the last release');

    return mergeContent({ base, live, released: input.document });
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
    readReleased,
    readLive,

    // What the game's image adds at a start. A release adds each later file, so a restart never
    // takes a live game back to its image. A new PLAY_FORMAT leaves no live version, so the image's
    // content then goes over the published one, as a release's does.
    readFirst(image: Parameters<AddVersion>[0]): Parameters<AddVersion>[0] | null {
      return readLive() ? null : image;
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

      const content = resolveContent(input.content);
      const released = input.content?.kind === 'released' ? input.content.document : null;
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

      return {
        kind: 'next',
        fileHash,
        source,
        isNewFile: !saved,
        lowestAppNumber,
        content,
        released,
      };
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

        if (next.released) {
          writeReleased(tx, next.released);
        }

        if (next.isNewFile) {
          tx.all(
            play
              .insertInto('play_rules_files')
              .values({ hash: next.fileHash, source: next.source })
              .onConflict((row) => row.column('hash').doUpdateSet({ source: next.source })),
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

    // a release whose changes are live already still moves what the next one starts from
    writeReleased(content: ContentDocument) {
      file.run((tx) => {
        writeReleased(tx, content);
      });
    },

    readCounted: (name: string) =>
      readNewestContent()?.counted.find((row) => row.name === name) ?? null,
  };
}

function parseDocument(text: string): ContentDocument {
  const document: unknown = JSON.parse(text);

  invariant(typeof document === 'object' && document && isContentDocument(document));

  return document;
}

// the game gives each document its number, so the number that came with it says nothing
function isSameContent(left: ContentDocument, right: ContentDocument) {
  const contentVersion = '';

  return (
    JSON.stringify({ ...left, contentVersion }) === JSON.stringify({ ...right, contentVersion })
  );
}

function writeReleased(tx: Tx, content: ContentDocument) {
  const document = JSON.stringify(content);

  tx.all(
    play
      .insertInto('play_released_content')
      .values({ id: 1, document })
      .onConflict((conflict) => conflict.column('id').doUpdateSet({ document })),
  );
}
