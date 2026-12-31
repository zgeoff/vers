// The functions of `Rules` and the types that they name in the same file, with comments and layout
// taken out. An app calls these functions, so an app that knows other ones can't use the file.
export function collectSignatures(source: string): ReadonlyArray<string> {
  const declarations = new Map<string, string>();

  for (const match of source.matchAll(
    /^export (?:interface|type) (?<name>\w+)[\s\S]*?(?=^(?:export|interface|type) |(?![\s\S]))/gmu,
  )) {
    const name = match.groups?.['name'];

    if (name !== undefined) {
      const bare = match[0].replaceAll(/\/\/.*$/gmu, '').replaceAll(/\s+/gu, ' ');

      declarations.set(name, bare.trim());
    }
  }

  const rules = declarations.get('Rules');

  if (rules === undefined) {
    throw new TypeError('Missing Rules');
  }

  const named = [...new Set(rules.match(/\w+/gu))].filter((name) => name !== 'Rules').toSorted();

  return [rules, ...named.flatMap((name) => declarations.get(name) ?? [])];
}
