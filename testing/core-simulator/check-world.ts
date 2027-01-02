import type { OwnGoods } from '@vers/play/contract';
import { z } from 'zod';
import { collectFights } from './src/observations/collect-fights.ts';
import type { Observations } from './src/rules/collect-broken-rules';
import { collectBrokenRules } from './src/rules/collect-broken-rules.ts';
import { fillCounts } from './src/rules/fill-counts';
import type { World } from './start-world';

export async function checkWorld(world: World, when: 'now' | 'at-rest') {
  const avatarID = world.id;

  world.checkObservations();

  const batches = world.batches.length;
  const avatar = world.readRow();

  const paid = await world.scan();

  const reports = world.reports.filter((row) => row.avatarID === avatarID);

  const nodes = await world.records(avatar.lastStoredID);

  const inventory: {
    counts: Array<{ owner: string; name: string; amount: number }>;
    items: Array<{ owner: string; itemID: string }>;
  } = { counts: [], items: [] };

  let cursor: string | null = null;

  while (true) {
    const page: OwnGoods = await world.goods(cursor);

    if (cursor === null) {
      inventory.counts = page.account.counts.map((count) => ({ owner: avatarID, ...count }));
    }

    if (page.gear.length === 0) {
      break;
    }

    for (const gear of page.gear) {
      const item = gear.item;

      if (cursor !== null && item.id <= cursor) {
        throw new Error('Gear cursor did not advance');
      }

      inventory.items.push({ owner: avatarID, itemID: item.id });

      cursor = item.id;
    }
  }

  const saved = collectFights(world.commits);

  const closes: Array<Observations['closes'][number]> = saved.closes.map((close) =>
    Object.assign(close, { items: [] }),
  );

  const pending = [];

  for (const delivery of world.deliveries) {
    const reply = delivery.reply;

    if (reply.outcome.kind === 'never') {
      pending.push(reply.outcome.reason);
    }
  }

  const devices = [world.laptop, world.phone];
  const unsent = [];
  const notices = [];

  for (const device of devices) {
    unsent.push(...(await device.store.readUnsent(avatarID)));

    // a notice that waits in the save shows as soon as the player opens a tab there
    const waiting = await device.store.readNotices(world.accountID);

    const shown = new Map(
      [...device.told, ...waiting].map((notice) => [notice.id, notice] as const),
    );

    for (const notice of shown.values()) {
      notices.push({ ...notice, device: device.name });
    }
  }

  world.checkObservations();

  // the last read of all, because a service in a process of its own can commit during any other
  const latest = world.readRow();

  if (
    !nodes ||
    avatar.lastStoredID !== latest.lastStoredID ||
    avatar.settledID !== latest.settledID ||
    world.batches.length !== batches
  ) {
    return null;
  }

  if (
    avatar.isHeld ||
    avatar.tipEntryID !== avatar.settledID ||
    avatar.openEntryID !== null ||
    unsent.length > 0
  ) {
    pending.push(avatarID);
  }

  const records = {
    saves: saved.fights,
    closes,
    accepted: world.accepted,
    pending,
    signIns: world.signIns,
    historyID: avatar.historyID,
    signedAway: world.signedAway,
    notices,
    settled: paid.map((row) => ({ avatarID, closeID: row.entryID })),
    xp: paid.map((row) => ({ avatarID, closeID: row.entryID, amount: row.xp })),
    clears: world.clears,
    mints: world.batches
      .filter((batch) => batch.feature === undefined)
      .map((batch) => ({
        avatarID,
        closeID: batch.key,
        items: batch.moves.filter((move) => move.kind === 'item').map((move) => move.itemID),
      })),
    reports: reports.map((row) => ({
      avatarID,
      closeID: row.closeID ?? 'missing',
      reportID: String(row.number),
    })),
    batches: world.batches,
  };

  const broken = [];

  if (world.unexplainedGoods()) {
    broken.push({ rule: 'goods-wrong', detail: 'unbatched change' });
  }

  for (const row of world.settlements) {
    const checked = world.proofs.get(row.entryID);

    if (row.avatarID === avatarID && checked && checked.proof.state.xp !== row.xp) {
      broken.push({ rule: 'fight-half-paid', detail: 'committed XP' });
    }
  }

  if (world.wrongProofs.length > 0) {
    broken.push({ rule: 'fight-half-paid', detail: 'a replay proves another pay' });
  }

  const final = world.batches.at(-1)?.after ?? { counts: [], items: [] };

  if (!Bun.deepEquals(inventory, final)) {
    broken.push({ rule: 'goods-wrong', detail: 'owner inventory' });
  }

  const tip = avatar.settledID === null ? undefined : world.proofs.get(avatar.settledID);

  if (avatar.tipEntryID === avatar.settledID && avatar.settledID !== null) {
    const writer = devices.find((device) => device.name === avatar.deviceID);

    const savedAvatar = await writer?.store.readAvatar(avatarID);

    if (
      when === 'at-rest' &&
      avatar.openEntryID === null &&
      tip &&
      savedAvatar &&
      z.object({ xp: z.number() }).safeParse(savedAvatar.play.core).data?.xp !== tip.proof.state.xp
    ) {
      broken.push({ rule: 'fight-half-paid', detail: 'saved XP' });
    }

    const expected = tip?.proof.state.records.filter((row) => row.value !== null);

    if (
      !expected ||
      !Bun.deepEquals(
        new Map(nodes.map((row) => [z.object({ id: z.string() }).parse(row.key).id, row.value])),
        new Map(expected.map((row) => [z.object({ id: z.string() }).parse(row.key).id, row.value])),
      ) ||
      nodes.length !== expected.length
    ) {
      broken.push({ rule: 'fight-half-paid', detail: 'settled node records' });
    }
  }

  for (const row of paid) {
    const batch = world.batches.find(
      (entry) => entry.feature === undefined && entry.key === row.entryID,
    );

    const checked = world.proofs.get(row.entryID);

    if (
      !checked ||
      checked.role !== 'closes' ||
      checked.proof.state.entryID !== row.entryID ||
      checked.proof.state.avatarID !== avatarID ||
      checked.proof.state.xp - checked.priorXP !== row.xp
    ) {
      broken.push({ rule: 'fight-half-paid', detail: 'unproved payment' });
    } else {
      const items = [];

      const totals = new Map<string, number>();

      for (const drop of checked.proof.drops) {
        const needs = drop.needs;

        if (
          needs &&
          (!batch ||
            !batch.before.counts.some(
              (count) =>
                count.owner === avatarID &&
                count.name === needs.name &&
                'grantID' in count &&
                count.grantID === needs.grantID,
            ))
        ) {
          continue;
        }

        if (drop.kind === 'item') {
          items.push(drop.item);
        } else {
          totals.set(drop.count.name, (totals.get(drop.count.name) ?? 0) + drop.count.amount);
        }
      }

      const close = closes.find((entry) => entry.closeID === row.entryID);

      if (close) {
        close.items = items.map((item) => item.id);
      }

      const proved = fillCounts(
        Array.from(totals, ([name, amount]) => ({ name, amount })),
        (batch?.before.counts ?? []).filter((count) => count.owner === avatarID),
      );

      if (!Bun.deepEquals(items, row.items) || !Bun.deepEquals(proved, row.counts)) {
        broken.push({ rule: 'fight-half-paid', detail: 'proved drops' });
      }
    }

    const counts = batch?.moves
      .filter((move) => move.kind === 'count')
      .map((count) => ({ name: count.name, amount: count.amount }));

    if (
      !Bun.deepEquals(counts, row.counts) ||
      batch?.moves.some((move) => move.kind === 'hold' || move.to !== avatarID) === true
    ) {
      broken.push({ rule: 'fight-half-paid', detail: 'mint recipient or counts' });
    }
  }

  for (const row of reports) {
    const xp = row.figures.filter((figure) => figure.name === 'play/xp');
    const close = closes.find((entry) => entry.closeID === row.closeID);
    const proof = close ? world.proofs.get(close.closeID)?.proof : undefined;

    const link = world.commits
      .flatMap((commit) => commit.write.links)
      .find((entry) => entry.kind === 'entry' && entry.entry.id === close?.closeID);

    const amount =
      link?.kind === 'entry'
        ? z.object({ xp: z.number() }).parse(link.entry.stated.core).xp
        : undefined;

    if (
      !Bun.deepEquals(
        row.figures.filter((figure) => figure.name !== 'play/xp'),
        proof?.figures,
      )
    ) {
      broken.push({ rule: 'fight-half-paid', detail: 'report figures' });
    }

    if (xp.length !== 1 || xp[0]?.amount !== amount) {
      broken.push({ rule: 'fight-half-paid', detail: 'report XP' });
    }
  }

  return [...collectBrokenRules(records, when), ...broken];
}
