import assert from 'node:assert/strict';
import type { OwnGoods } from '@vers/play/contract';
import { z } from 'zod';
import type { Observations } from './src/collect-broken-rules';
import { collectBrokenRules } from './src/collect-broken-rules.ts';
import type { World } from './start-world';

export async function checkWorld(world: World, when: 'now' | 'at-rest') {
  const avatarID = world.id;

  const avatar = await world.read();
  const paid = await world.scan();

  const reports = [];
  let after = 0;

  while (true) {
    const page = await world.reports(after, 500);

    if (page.kind !== 'reports') {
      throw new Error('report scan interrupted');
    }

    reports.push(
      ...page.reports.filter((row) => row.avatarID === avatarID && row.stream === 'play'),
    );

    if (page.reports.length < 500) {
      break;
    }

    if (page.last <= after) {
      throw new Error('report cursor did not advance');
    }

    after = page.last;
  }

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

  const latest = await world.read();

  if (
    !nodes ||
    avatar.lastStoredID !== latest.lastStoredID ||
    avatar.news.settledID !== latest.news.settledID
  ) {
    return null;
  }

  const saves = [];
  const closes: Array<Observations['closes'][number]> = [];
  const pending = [];
  const accepted = [];
  let prior = 0;

  const cleared = new Set<string>();

  let open = null;

  for (const commit of world.commits) {
    const write = commit.write;

    for (const link of write.links) {
      const entry = link.kind === 'entry' ? link.entry : null;

      if (!entry) {
        continue;
      }

      if (entry.role === 'opens') {
        open = entry.id;
      }

      if (entry.role !== 'closes') {
        continue;
      }

      const closeID = entry.id;

      open = null;

      const core = z.object({ xp: z.number() }).parse(entry.stated.core);
      let clear = null;

      for (const row of entry.stated.puts) {
        const id = z.object({ id: z.string() }).parse(row.key).id;

        if (
          !cleared.has(id) &&
          z.object({ isCleared: z.literal(true) }).safeParse(row.value).success
        ) {
          cleared.add(id);

          clear = Number(id.split('_')[0]);
        }
      }

      saves.push({ avatarID, closeID, playedMs: entry.playedMs });

      closes.push({
        avatarID,
        closeID,
        xp: core.xp - prior,
        clear,
        reportID: String(closes.length + 1),
        items: [],
      });

      prior = core.xp;
    }
  }

  if (open !== null) {
    saves.push({ avatarID, closeID: open, playedMs: 0 });
  }

  for (const delivery of world.deliveries) {
    const input = delivery.input;
    const reply = delivery.reply;

    if (reply.outcome.kind === 'landed' && input.links.length > 0) {
      assert.ok(reply.lastStoredID !== null && reply.lastStoredID.length > 0);

      accepted.push({
        linkID: reply.lastStoredID,
        history: input.historyID,
        live: delivery.live,
      });
    }

    if (reply.outcome.kind === 'never') {
      pending.push(reply.outcome.reason);
    }
  }

  const unsent = await world.store.readUnsent(avatarID);

  if (
    avatar.news.isHeld ||
    avatar.tipEntryID !== avatar.news.settledID ||
    avatar.openStage ||
    unsent.length > 0
  ) {
    pending.push(avatarID);
  }

  const records = {
    saves,
    closes,
    accepted,
    pending,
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
    reports: reports.map((row, index) => ({
      avatarID,
      closeID: closes[index]?.closeID ?? 'missing',
      reportID: String(row.number),
    })),
    batches: world.batches,
    notices: world.told.flatMap((notice) =>
      notice.lost && notice.avatarID !== null
        ? [
            {
              avatarID: notice.avatarID,
              playedMs: notice.lost.playedMs,
              fights: notice.lost.fights,
            },
          ]
        : [],
    ),
  };

  const broken = [];
  const final = world.batches.at(-1)?.after ?? { counts: [], items: [] };

  if (!Bun.deepEquals(inventory, final)) {
    broken.push({ rule: 'goods-wrong', detail: 'owner inventory' });
  }

  const tip = avatar.news.settledID === null ? undefined : world.proofs.get(avatar.news.settledID);

  if (avatar.tipEntryID === avatar.news.settledID && avatar.news.settledID !== null) {
    const savedAvatar = await world.store.readAvatar(avatarID);

    if (
      when === 'at-rest' &&
      !avatar.openStage &&
      tip &&
      z.object({ xp: z.number() }).safeParse(savedAvatar?.play.core).data?.xp !== tip.proof.state.xp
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

      if (
        !Bun.deepEquals(items, row.items) ||
        !Bun.deepEquals(
          Array.from(totals, ([name, amount]) => ({ name, amount })),
          row.counts,
        )
      ) {
        broken.push({ rule: 'fight-half-paid', detail: 'proved drops' });
      }
    }

    const counts = batch?.moves
      .filter((move) => move.kind === 'count')
      .map((count) => ({ name: count.name, amount: count.amount }));

    if (
      !Bun.deepEquals(counts, row.counts) ||
      batch?.moves.some((move) => move.to !== avatarID) === true
    ) {
      broken.push({ rule: 'fight-half-paid', detail: 'mint recipient or counts' });
    }
  }

  for (const [index, row] of reports.entries()) {
    const xp = row.figures.filter((figure) => figure.name === 'play/xp');
    const close = closes[index];
    const proof = close ? world.proofs.get(close.closeID)?.proof : undefined;

    const saved = world.commits
      .flatMap((commit) => commit.write.links)
      .find((link) => link.kind === 'entry' && link.entry.id === close?.closeID);

    const amount =
      saved?.kind === 'entry'
        ? z.object({ xp: z.number() }).parse(saved.entry.stated.core).xp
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
