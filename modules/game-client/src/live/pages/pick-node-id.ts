// the node that a path opens on the map, or null for a path that opens none
export function pickNodeID(path: string): string | null {
  return /^\/explore\/node\/(?<nodeID>[^/]+)$/u.exec(path)?.groups?.['nodeID'] ?? null;
}
