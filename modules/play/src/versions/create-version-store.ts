import type { ContentDocument } from '@vers/rules';
import type { SQLiteFile } from '@vers/sqlite';
import { play } from '../storage/play';
import type { BuiltRulesFile, RulesVersion } from '../types';

export function createVersionStore(
  file: SQLiteFile,
  image: BuiltRulesFile,
  content: ContentDocument,
) {
  const readVersion = () => {
    const [row] = file.read(play.selectFrom('play_versions').selectAll().where('number', '=', 1));

    if (!row) {
      return null;
    }

    if (
      row.source !== image.source ||
      row.file_hash !== image.hash ||
      row.content_json !== JSON.stringify(content)
    ) {
      throw new Error('Stored version differs from the game image');
    }

    return {
      number: row.number,
      fileHash: row.file_hash,
      contentVersion: row.content_version,
      lowestAppNumber: row.lowest_app_number,
      goodForMs: row.good_for_ms,
    };
  };

  const writeVersion = (
    version: RulesVersion,
    rules: BuiltRulesFile,
    document: ContentDocument,
  ): undefined => {
    file.run<undefined>((tx) => {
      tx.all(
        play.insertInto('play_versions').values({
          number: version.number,
          file_hash: version.fileHash,
          source: rules.source,
          content_version: version.contentVersion,
          content_json: JSON.stringify(document),
          lowest_app_number: version.lowestAppNumber,
          good_for_ms: version.goodForMs,
        }),
      );
    });
  };

  const readRules = (number: number) => {
    const version = readVersion();

    if (!version || version.number !== number) {
      throw new Error('No admitted image');
    }

    return { rulesFile: { hash: image.hash, source: image.source }, content };
  };

  return { readVersion, writeVersion, readRules };
}
