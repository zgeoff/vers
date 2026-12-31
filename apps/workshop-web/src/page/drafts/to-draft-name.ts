const LONGEST_NAME = 64;

// The name a draft is saved under, such as harder-wolves for "Harder wolves!".
export function toDraftName(text: string): string {
  return text
    .toLowerCase()
    .replaceAll(/[^a-z0-9]+/gu, '-')
    .replace(/^-/u, '')
    .slice(0, LONGEST_NAME)
    .replace(/-$/u, '');
}
