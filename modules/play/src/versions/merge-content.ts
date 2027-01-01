import { stringifyCanonical } from '@vers/canonical-json';
import type { Json } from '@vers/canonical-json';
import type { ContentDocument } from '@vers/rules';
import { isContentDocument, isJson } from '@vers/rules/contract';
import invariant from 'tiny-invariant';

interface ReleasedContent {
  // what the last release carried. Null before the first one that carried content
  readonly base: ContentDocument | null;
  readonly live: ContentDocument;
  readonly released: ContentDocument;
}

// Puts what changed in the repo since the last release into the live content. A number that someone
// tuned on the live game stays, even when the repo changed it too.
export function mergeContent(contents: ReleasedContent): ContentDocument {
  if (contents.base === null) {
    return contents.live;
  }

  const merged = mergeValue(
    toJSON(contents.base),
    toJSON(contents.live),
    toJSON(contents.released),
  );

  invariant(isObject(merged) && isContentDocument(merged), 'Expected content');

  return merged;
}

type Found = Json | undefined;

function mergeValue(base: Found, live: Found, released: Found): Found {
  if (isSame(released, base)) {
    return live;
  }

  if (isSame(live, base)) {
    return released;
  }

  // the repo took it out, so the new rules may not know it
  if (released === undefined) {
    return undefined;
  }

  if (isObject(base) && isObject(live) && isObject(released)) {
    return mergeObject(base, live, released);
  }

  if (Array.isArray(base) && Array.isArray(live) && Array.isArray(released)) {
    return mergeList(base, live, released);
  }

  return live;
}

function isSame(left: Found, right: Found) {
  if (left === undefined || right === undefined) {
    return left === right;
  }

  return stringifyCanonical(left) === stringifyCanonical(right);
}

type JSONObject = Readonly<Record<string, Json>>;

function isObject(value: Found): value is JSONObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mergeObject(base: JSONObject, live: JSONObject, released: JSONObject): Json {
  const name = findName(base);

  // an affix whose line names another stat has nothing left of the number that was tuned
  if (findName(released) !== name) {
    return released;
  }

  if (findName(live) !== name) {
    return live;
  }

  const merged: Record<string, Json> = {};

  for (const key of new Set([...Object.keys(live), ...Object.keys(released)])) {
    const value = mergeValue(base[key], live[key], released[key]);

    if (value !== undefined) {
      merged[key] = value;
    }
  }

  return merged;
}

// the fields that say which thing an entry of the content is
const nameFields = ['id', 'name', 'archetypeID', 'enemy', 'stat', 'kind'];

function findName(entry: Json): string | null {
  if (typeof entry === 'string') {
    return entry;
  }

  if (!isObject(entry)) {
    return null;
  }

  for (const field of nameFields) {
    const value = entry[field];

    if (typeof value === 'string') {
      return value;
    }
  }

  return null;
}

function mergeList(
  base: ReadonlyArray<Json>,
  live: ReadonlyArray<Json>,
  released: ReadonlyArray<Json>,
): Json {
  const before = toNamed(base);
  const tuned = toNamed(live);
  const next = toNamed(released);

  // a list whose entries have no names is one value
  if (!before || !tuned || !next) {
    return live;
  }

  const merged = new Map<string, Json>();

  for (const name of new Set([...tuned.keys(), ...next.keys()])) {
    const value = mergeValue(before.get(name), tuned.get(name), next.get(name));

    if (value !== undefined) {
      merged.set(name, value);
    }
  }

  const names = isSameOrder([...before.keys()], [...tuned.keys()])
    ? mergeOrder([...next.keys()], [...tuned.keys()])
    : mergeOrder([...tuned.keys()], [...next.keys()]);

  return names.flatMap((name) => merged.get(name) ?? []);
}

// Null when an entry has no name. Two lines can add to one stat, so the second of them has a name of
// its own.
function toNamed(list: ReadonlyArray<Json>): Map<string, Json> | null {
  const named = new Map<string, Json>();
  const counts = new Map<string, number>();

  for (const entry of list) {
    const name = findName(entry);

    if (name === null) {
      return null;
    }

    const count = counts.get(name) ?? 0;

    counts.set(name, count + 1);
    named.set(`${name} ${count}`, entry);
  }

  return named;
}

function isSameOrder(first: ReadonlyArray<string>, second: ReadonlyArray<string>) {
  const shared = first.filter((name) => second.includes(name));
  const other = second.filter((name) => first.includes(name));

  return shared.every((name, index) => name === other[index]);
}

// Each name that only the second list has goes after the one that it follows there.
function mergeOrder(first: ReadonlyArray<string>, second: ReadonlyArray<string>) {
  const order = [...first];
  let previous = -1;

  for (const name of second) {
    if (!order.includes(name)) {
      order.splice(previous + 1, 0, name);
    }

    previous = order.indexOf(name);
  }

  return order;
}

function toJSON(content: ContentDocument): Json {
  const value: unknown = content;

  invariant(isJson(value), 'Expected JSON content');

  return value;
}
