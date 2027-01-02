import { isRecord } from '@zgeoff/std';
import { z } from 'zod';
import type { FeatureFolder } from './types';

export const contentPaths = [
  'modules/play/starting-content.json',
  'modules/rules/chains/content.json',
];

interface Leaving {
  readonly names: ReadonlyArray<string>;
  readonly unpaid: ReadonlyArray<string>;
  readonly paid: ReadonlyArray<string>;
}

const limits = z.array(z.object({ name: z.string() }));

export function collectLeaving(
  removed: ReadonlyArray<Pick<FeatureFolder, 'kind' | 'name'>>,
  faucets: Readonly<Record<string, unknown>>,
): Leaving {
  // an effect can share a feature's name, and pays nothing
  const payers = new Set(
    removed.filter((feature) => feature.kind !== 'effect').map((feature) => feature.name),
  );

  const unpaid: Array<string> = [];
  const paid: Array<string> = [];

  for (const [feature, perDay] of Object.entries(faucets)) {
    const list = payers.has(feature) ? unpaid : paid;

    list.push(...limits.parse(perDay).map((limit) => limit.name));
  }

  return { names: removed.map((feature) => feature.name), unpaid, paid };
}

// Lists the lines that name what goes, or an entry that goes with it.
export function pickContentLines(path: string, source: string, leaving: Leaving) {
  const names = leaving.names;
  const gone = dropContent(JSON.parse(source), leaving).gone;

  return source.split('\n').flatMap((line, index) => {
    const strings = [...line.matchAll(/"(?<text>[^"]*)"/gu)].map(
      (found) => found.groups?.['text'] ?? '',
    );

    return strings.some(
      (text) => names.includes(text) || isOwned(text, names) || gone.includes(text),
    )
      ? [`${path}:${index + 1}: ${line.trim()}`]
      : [];
  });
}

// Leaves out the smallest entry of a list that holds what a feature or an effect owns, such as
// `bleeding/chance`, then what refers by name to an entry that went. A mark that nothing pays any
// more goes too, and then whatever dropped for that mark alone.
export function dropContent(value: unknown, leaving: Leaving) {
  const names = leaving.names;
  const drops = listDrops(value);

  const marks = new Set(drops.map((drop) => drop.needs));
  const sources = new Set([...leaving.paid, ...drops.map((drop) => drop.name)]);
  const gone = new Set(leaving.unpaid.filter((name) => marks.has(name) && !sources.has(name)));

  let content = dropTitledEffects(value, names);
  let count: number;

  do {
    count = gone.size;
    content = dropEntries(content, (text) => isOwned(text, names) || gone.has(text), gone);

    const dropped = new Set(listDrops(content).map((drop) => drop.name));

    for (const drop of drops) {
      if (!dropped.has(drop.name) && !leaving.paid.includes(drop.name)) {
        gone.add(drop.name);
      }
    }
  } while (gone.size > count);

  return { content, gone: [...gone] };
}

interface Drop {
  readonly name: string;
  readonly needs: unknown;
}

// only what an enemy drops says what it needs
function listDrops(value: unknown): ReadonlyArray<Drop> {
  if (Array.isArray(value)) {
    return value.flatMap((entry: unknown) => listDrops(entry));
  }

  if (!isRecord(value)) {
    return [];
  }

  if (isDrop(value) && typeof value['name'] === 'string') {
    return [{ name: value['name'], needs: value['needs'] }];
  }

  return Object.values(value).flatMap((entry) => listDrops(entry));
}

function isDrop(entry: Readonly<Record<string, unknown>>) {
  return Object.hasOwn(entry, 'needs');
}

// An effect's title goes with it. Only this list holds an effect's own name, so a skill or an enemy
// that happens to share the name stays. The recorded fights hold their content one level down.
function dropTitledEffects(value: unknown, names: ReadonlyArray<string>): unknown {
  if (!isRecord(value)) {
    return value;
  }

  if (!Array.isArray(value['effects'])) {
    return isRecord(value['content'])
      ? { ...value, content: dropTitledEffects(value['content'], names) }
      : value;
  }

  const effects: Array<unknown> = value['effects'];

  return {
    ...value,
    effects: effects.filter(
      (effect) =>
        !(isRecord(effect) && typeof effect['id'] === 'string' && names.includes(effect['id'])),
    ),
  };
}

type IsGone = (text: string) => boolean;

function dropEntries(value: unknown, isGone: IsGone, gone: Set<string>): unknown {
  if (Array.isArray(value)) {
    const entries: Array<unknown> = value;

    return entries.flatMap((entry) => {
      if (!isNaming(entry, isGone)) {
        return [dropEntries(entry, isGone, gone)];
      }

      // another enemy can still drop the same thing
      if (isRecord(entry) && typeof entry['name'] === 'string' && !isDrop(entry)) {
        gone.add(entry['name']);
      }

      return [];
    });
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, dropEntries(entry, isGone, gone)]),
  );
}

function isNaming(value: unknown, isGone: IsGone): boolean {
  // an entry goes with the last of the names that it lists, such as a craft with no affix left
  if (Array.isArray(value)) {
    return (
      value.length > 0 &&
      value.every((entry: unknown) => typeof entry === 'string' && isGone(entry))
    );
  }

  return isRecord(value)
    ? Object.values(value).some((entry) => isNaming(entry, isGone))
    : typeof value === 'string' && isGone(value);
}

function isOwned(text: string, names: ReadonlyArray<string>) {
  return names.some((name) => text.startsWith(`${name}/`));
}
