const MOST = 5;

export function pickClosestPaths(paths: ReadonlyArray<string>, wanted: string): Array<string> {
  const target = wanted.toLowerCase();

  return paths
    .map((path) => ({ path, distance: measureDistance(path.toLowerCase(), target) }))
    .toSorted((left, right) => left.distance - right.distance)
    .slice(0, MOST)
    .map((entry) => entry.path);
}

// how many single letters to add, remove or change to turn one into the other
function measureDistance(left: string, right: string) {
  let above = Array.from({ length: right.length + 1 }, (_, index) => index);

  for (const [row, letter] of left.split('').entries()) {
    const current = [row + 1];

    for (const [column, other] of right.split('').entries()) {
      const change = letter === other ? 0 : 1;

      const costs = [
        (above[column + 1] ?? 0) + 1,
        (current[column] ?? 0) + 1,
        (above[column] ?? 0) + change,
      ];

      current.push(Math.min(...costs));
    }

    above = current;
  }

  return above.at(-1) ?? 0;
}
