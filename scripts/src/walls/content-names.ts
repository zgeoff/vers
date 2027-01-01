import { isRecord } from '@zgeoff/std';

export const contentPaths = [
  'modules/play/starting-content.json',
  'modules/rules/chains/content.json',
];

export function pickContentLines(path: string, source: string, names: ReadonlyArray<string>) {
  return source.split('\n').flatMap((line, index) => {
    const strings = [...line.matchAll(/"(?<text>[^"]*)"/gu)].map(
      (found) => found.groups?.['text'] ?? '',
    );

    return strings.some((text) => names.includes(text) || isOwned(text, names))
      ? [`${path}:${index + 1}: ${line.trim()}`]
      : [];
  });
}

// Leaves out the smallest entry of a list that holds what a feature or an effect owns, such as
// `bleeding/chance`, then what refers by name to an entry that went.
export function dropContent(value: unknown, names: ReadonlyArray<string>): unknown {
  let gone: Array<string> = [];
  let kept = dropTitledEffects(value, names);

  do {
    const sought = gone;

    gone = [];
    kept = dropEntries(kept, (text) => isOwned(text, names) || sought.includes(text), gone);
  } while (gone.length > 0);

  return kept;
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

function dropEntries(value: unknown, isGone: IsGone, gone: Array<string>): unknown {
  if (Array.isArray(value)) {
    const entries: Array<unknown> = value;

    return entries.flatMap((entry) => {
      if (!isNaming(entry, isGone)) {
        return [dropEntries(entry, isGone, gone)];
      }

      if (isRecord(entry) && typeof entry['name'] === 'string') {
        gone.push(entry['name']);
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
