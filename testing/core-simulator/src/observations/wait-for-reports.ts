import type { createWorld } from '../../create-world';

type ReportedWorld = Pick<Awaited<ReturnType<typeof createWorld>>, 'readTables'>;

// The kit reads reports in real time, however far the clock moves. This waits until each feature that
// reads them has read all that the game has paid.
export async function waitForReports(world: ReportedWorld) {
  const deadline = performance.now() + 10_000;

  while (readUnread(world) > 0) {
    if (performance.now() > deadline) {
      throw new Error('The features never read every report');
    }

    await Bun.sleep(20);
  }
}

function readUnread(world: ReportedWorld) {
  const features = world.readTables('features');
  const paid = pickLast(world.readTables('game')['reports_play'] ?? []);
  const copied = pickLast(features['feature_reports'] ?? []);

  return (features['feature_cursors'] ?? []).filter(
    (cursor) => Number(cursor['position']) < (cursor['reader'] === 'play' ? paid : copied),
  ).length;
}

function pickLast(rows: ReadonlyArray<Record<string, unknown>>) {
  return Math.max(0, ...rows.map((row) => Number(row['position'])));
}
