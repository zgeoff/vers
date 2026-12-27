export function findCoordinates(nodeID: string): readonly [number, number] | undefined {
  const [x, y] = nodeID.split('_').map(Number);

  if (
    x === undefined ||
    y === undefined ||
    !Number.isSafeInteger(x) ||
    !Number.isSafeInteger(y) ||
    `${x}_${y}` !== nodeID ||
    x < -33_554_432 ||
    x >= 33_554_432 ||
    y < -33_554_432 ||
    y >= 33_554_432
  ) {
    return undefined;
  }

  return [x, y];
}
