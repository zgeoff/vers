import { isRecord } from '@zgeoff/std';

// The files that name what a feature or an effect adds to the content.
export const contentPaths = [
  'modules/play/starting-content.json',
  'modules/rules/chains/content.json',
];

export function pickContentLines(path: string, source: string, names: ReadonlyArray<string>) {
  return source.split('\n').flatMap((line, index) => {
    const strings = [...line.matchAll(/"(?<text>[^"]*)"/gu)].map((found) => found.groups?.['text']);

    return strings.some((text) => isNamed(text, names))
      ? [`${path}:${index + 1}: ${line.trim()}`]
      : [];
  });
}

// Leaves out the smallest entry of a list that holds each name.
export function dropContent(value: unknown, names: ReadonlyArray<string>): unknown {
  if (Array.isArray(value)) {
    return value
      .filter((entry: unknown) => !isNaming(entry, names))
      .map((entry: unknown) => dropContent(entry, names));
  }

  if (!isRecord(value)) {
    return value;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [key, dropContent(entry, names)]),
  );
}

function isNaming(value: unknown, names: ReadonlyArray<string>): boolean {
  return isRecord(value)
    ? Object.values(value).some((entry) => isNaming(entry, names))
    : isNamed(value, names);
}

function isNamed(value: unknown, names: ReadonlyArray<string>) {
  return (
    typeof value === 'string' &&
    names.some((name) => value === name || value.startsWith(`${name}/`))
  );
}
