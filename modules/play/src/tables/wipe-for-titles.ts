import type { Migration } from '@vers/sqlite';
import { wipePlay } from './wipe-play';

export const wipeForTitles: Migration = {
  number: 13,
  name: 'wipe-8',
  up(all) {
    wipePlay(all);
    all('DELETE FROM play_rights', []);
    all('UPDATE play_avatars SET settled_open_entry_id = NULL', []);

    const [newest] = all(
      `SELECT v.number, c.document FROM play_rules_versions v
        JOIN play_contents c ON c.version = v.content_version ORDER BY v.number DESC LIMIT 1`,
      [],
    );

    if (!newest) {
      return;
    }

    const document: unknown = JSON.parse(String(newest['document']));

    if (!isUntitled(document)) {
      return;
    }

    const [last] = all('SELECT MAX(CAST(version AS INTEGER)) AS version FROM play_contents', []);
    const contentVersion = String(Number(last?.['version']) + 1);

    all('INSERT INTO play_contents VALUES (?, ?)', [
      contentVersion,
      JSON.stringify({ ...buildTitledContent(document), contentVersion }),
    ]);

    // the next version is made from the newest one's content
    all('UPDATE play_rules_versions SET content_version = ? WHERE number = ?', [
      contentVersion,
      newest['number'] ?? null,
    ]);
  },
};

interface Line {
  readonly stat: string;
}

interface UntitledAffix {
  readonly name: string;
  readonly line: Line;
}

interface UntitledContent {
  readonly items: {
    readonly affixes: ReadonlyArray<UntitledAffix>;
    readonly bases: ReadonlyArray<{ readonly lines: ReadonlyArray<Line> }>;
  };
  readonly gear: { readonly slots: ReadonlyArray<{ readonly emptyLines: ReadonlyArray<Line> }> };
}

function isUntitled(document: unknown): document is UntitledContent {
  return (
    typeof document === 'object' &&
    document !== null &&
    !('stats' in document) &&
    'items' in document &&
    typeof document.items === 'object' &&
    document.items !== null &&
    'affixes' in document.items &&
    'gear' in document
  );
}

function buildTitledContent(document: UntitledContent): object {
  const items = document.items;
  const gear = document.gear;

  const given = new Set([
    ...items.bases.flatMap((base) => base.lines.map((line) => line.stat)),
    ...items.affixes.map((affix) => affix.line.stat),
    ...gear.slots.flatMap((slot) => slot.emptyLines.map((line) => line.stat)),
  ]);

  return {
    ...document,
    stats: [...given].map((name) => buildTitledStat(name)),
    items: { ...items, affixes: items.affixes.map((affix) => buildTitledAffix(affix)) },
  };
}

function buildTitledStat(name: string) {
  return {
    name,
    title: name.replace(/^fight\//u, '').replaceAll('/', ' '),
    unit: name.endsWith('/chance') ? 'chance' : 'points',
  };
}

function buildTitledAffix(affix: UntitledAffix) {
  return { ...affix, title: `${affix.name.charAt(0).toUpperCase()}${affix.name.slice(1)}` };
}
