// what a player reads for each stat that content of the format before this one could give
const statTitles = [
  { name: 'fight/damage', title: 'damage', unit: 'points' },
  { name: 'fight/life', title: 'life', unit: 'points' },
  { name: 'bleeding/chance', title: 'chance to bleed', unit: 'chance' },
];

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
    stats: statTitles.filter((stat) => given.has(stat.name)),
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

function buildTitledAffix(affix: UntitledAffix) {
  return { ...affix, title: `${affix.name.charAt(0).toUpperCase()}${affix.name.slice(1)}` };
}
