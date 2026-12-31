import { isRecord } from '@zgeoff/std';

// A list's member goes by its own name, so a path still points at the same wolf after another enemy
// joins the list. Two members that share a name go by their places, and so does one whose name could
// be the place of another.
export function nameMembers(list: ReadonlyArray<unknown>): Array<string> {
  const names = list.map((member) => findName(member));

  return names.map((name, index) =>
    name === null || names.indexOf(name) !== names.lastIndexOf(name) ? String(index) : name,
  );
}

const fields = ['id', 'name', 'archetypeID', 'enemy', 'stat'] as const;

function findName(member: unknown) {
  if (!isRecord(member)) {
    return null;
  }

  for (const field of fields) {
    const name = member[field];

    if (typeof name === 'string' && name !== '') {
      return /^\d+$/u.test(name) ? null : name;
    }
  }

  return null;
}
