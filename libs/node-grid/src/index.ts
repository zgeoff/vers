const radius = 2;

function inBounds(axis: number) {
  return Number.isInteger(axis) && axis >= -33_554_432 && axis < 33_554_432;
}

function findPosition(id: string) {
  const [x, y] = id.split('_').map(Number);

  return x !== undefined && y !== undefined && inBounds(x) && inBounds(y) && `${x}_${y}` === id
    ? { x, y }
    : null;
}

function listNearby(x: number, y: number) {
  const ids: Array<string> = [];

  for (let dx = -radius; dx <= radius; dx += 1) {
    for (let dy = -radius; dy <= radius; dy += 1) {
      if (Math.abs(dx + dy) <= radius && inBounds(x + dx) && inBounds(y + dy)) {
        ids.push(`${x + dx}_${y + dy}`);
      }
    }
  }

  return ids;
}

export function readRevealableNode(
  nodeID: string,
  hasClear: (nearby: ReadonlyArray<string>) => boolean,
) {
  const position = findPosition(nodeID);

  if (!position) {
    return null;
  }

  const nearby = listNearby(position.x, position.y);

  return nearby.includes('0_0') || hasClear(nearby) ? position : null;
}

export function collectRevealCandidates(clears: Iterable<string>) {
  const ids = new Set(listNearby(0, 0));

  for (const id of clears) {
    const position = findPosition(id);

    if (position) {
      for (const nearby of listNearby(position.x, position.y)) {
        ids.add(nearby);
      }
    }
  }

  return [...ids];
}
