import { findCoordinates } from './find-coordinates';

interface Point {
  readonly id: string;
  readonly x: number;
  readonly y: number;
}

export function collectNeighbours(seed: number, nodeID: string): Array<string> {
  const coordinates = findCoordinates(nodeID);

  if (!coordinates) {
    throw new TypeError('Invalid node');
  }

  const [x, y] = coordinates;
  const origin = buildPoint(seed, x, y);
  const disc: Array<Point> = [];

  for (let dx = -2; dx <= 2; dx++) {
    for (let dy = Math.max(-2, -dx - 2); dy <= Math.min(2, -dx + 2); dy++) {
      disc.push(buildPoint(seed, x + dx, y + dy));
    }
  }

  return disc
    .filter((candidate) => {
      if (candidate.id === nodeID) {
        return false;
      }

      const distance = getDistanceSquared(origin, candidate);

      if (distance > 2.9 * 2.9) {
        return false;
      }

      const middle = { x: (origin.x + candidate.x) / 2, y: (origin.y + candidate.y) / 2 };

      return !disc.some(
        (point) =>
          point.id !== nodeID &&
          point !== candidate &&
          getDistanceSquared(middle, point) < distance / 4,
      );
    })
    .map((point) => point.id);
}

function buildPoint(seed: number, x: number, y: number): Point {
  const position = x + Math.imul(y, 198_491_317);

  return {
    id: `${x}_${y}`,
    x: Math.sqrt(3) * (x + y / 2) + getJitter(seed, position),
    y: 1.5 * y + getJitter(seed, position + 6_542_989),
  };
}

function getJitter(seed: number, position: number): number {
  let mixed = Math.imul(position, 0xb5297a4d) + (seed >>> 0);

  mixed ^= mixed >>> 8;
  mixed += 0x68e31da4;
  mixed ^= mixed << 8;
  mixed = Math.imul(mixed, 0x1b56c4e9);
  mixed ^= mixed >>> 8;

  return ((mixed >>> 0) / 2 ** 32 - 0.5) * 2 * 0.4;
}

function getDistanceSquared(left: Pick<Point, 'x' | 'y'>, right: Point): number {
  const dx = left.x - right.x;
  const dy = left.y - right.y;

  return dx * dx + dy * dy;
}
