import { isRecord } from '@zgeoff/std';
import { nameMembers } from './name-members';

// null when the path leads to no number
export function replaceNumber(
  document: Readonly<Record<string, unknown>>,
  path: string,
  value: number,
): Record<string, unknown> | null {
  const replaced = replaceAt(document, path.split('.'), value);

  return isRecord(replaced) ? replaced : null;
}

function replaceAt(node: unknown, path: ReadonlyArray<string>, value: number): unknown {
  const [name, ...rest] = path;

  if (name === undefined) {
    return typeof node === 'number' ? value : undefined;
  }

  if (Array.isArray(node)) {
    const members: ReadonlyArray<unknown> = node;
    const index = nameMembers(members).indexOf(name);
    const member = index === -1 ? undefined : replaceAt(members[index], rest, value);

    return member === undefined ? undefined : members.with(index, member);
  }

  if (!isRecord(node) || !Object.hasOwn(node, name)) {
    return undefined;
  }

  const member = replaceAt(node[name], rest, value);

  return member === undefined ? undefined : { ...node, [name]: member };
}
