// The published content as the wipe-8 migration leaves it. A migration never imports today's code, so
// this copies what it changes. The release checks the live content through it before the deploy,
// because the game migrates its content only once the new image starts.
export function buildUpgradedContent(document: object): object {
  if (!isUntitled(document)) {
    return document;
  }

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
