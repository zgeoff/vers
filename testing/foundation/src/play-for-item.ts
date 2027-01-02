import assert from 'node:assert/strict';
import { isJson } from '@vers/canonical-json';
import { buildEntry, buildStep, hashFact } from '@vers/chain';
import type { Stated, Step } from '@vers/chain';
import type { ApplyInput, RevealedNode, RuleAnswer } from '@vers/rules';
import { createFakeRulesFiles } from '@vers/rules-file/fake';
import { buildContent } from '@vers/rules/fixtures';
import { isRecord } from '@zgeoff/std';
import { sendPlayerCall } from './calls/send-player-call';
import { passExampleTime } from './example-clock/pass-example-time';
import type { startProcesses } from './processes/start-processes';

type Services = Awaited<ReturnType<typeof startProcesses>>;

type Player = Parameters<Services['signer']['createToken']>[0];

type Activity = [activityID: string, nodeID: string];

export function playForItem(
  services: Services,
  player: Player,
  avatarID: string,
  ...activity: Activity
) {
  return runJourney({ services, player, avatarID, activity, mode: 'example' });
}

interface Journey {
  services: Services;
  player: Player;
  avatarID: string;
  activity: Activity;

  // `landed` ends once the game holds the first whole fight, and leaves its pay to the caller
  mode: 'example' | 'restart' | 'mismatch' | 'invalid-figure' | 'landed';

  // runs once, while the game holds the first fight's opening and nothing after it
  duringFight?: () => Promise<void>;
}

export async function runJourney(journey: Journey) {
  const services = journey.services;
  const player = journey.player;
  const avatarID = journey.avatarID;
  const activity = journey.activity;
  const mode = journey.mode;
  const [activityID, nodeID] = activity;

  const token = await services.signer.createToken(player, 'play');

  const call = (name: string, input: unknown, status?: number) =>
    sendPlayerCall({ url: services.current('game').url, token }, name, input, status);

  const deviceID = 'one';
  const request = { avatarID, deviceID, unsentIDs: [] };

  const offered = await call('openAvatar', request);

  assert.ok(isRecord(offered) && isRecord(offered['news']));

  const [version] = readRows(offered['news']['versions']);

  assert.ok(
    version &&
      typeof version['fileHash'] === 'string' &&
      typeof version['contentVersion'] === 'string',
  );

  const fileHash = version['fileHash'];
  const contentVersion = version['contentVersion'];

  const file = await call('readRulesFile', { fileHash });

  assert.ok(isRecord(file) && typeof file['source'] === 'string');

  const source = file['source'];
  const files = createFakeRulesFiles(new Map([[fileHash, source]]));

  const prepared = await files.prepare({
    number: 1,
    fileHash,
    contentVersion,
    lowestAppNumber: 1,
    goodForMs: 259_200_000,
  });

  assert.equal(prepared.kind, 'ready');

  const loaded = await files.load(1);

  assert.ok(loaded.kind === 'loaded');

  const rules = loaded.rules;

  const document = await call('readContent', { contentVersion });

  const content = buildContent(document);

  const nodes = await call('revealNodes', { avatarID, nodeIDs: [nodeID] });

  const [node] = readRows(nodes);

  assert.ok(
    node &&
      node['id'] === nodeID &&
      node['kind'] === 'revealed-node' &&
      typeof node['contentsRoll'] === 'number' &&
      typeof node['seed'] === 'string',
  );

  const fact: RevealedNode = {
    id: nodeID,
    kind: 'revealed-node',
    contentsRoll: node['contentsRoll'],
    seed: node['seed'],
  };

  for (let attempt = 0; attempt < 12; attempt++) {
    const opened = await call('openAvatar', request);

    assert.ok(isRecord(opened) && opened['kind'] === 'opened');

    const historyID = opened['historyID'];
    const afterID = opened['lastStoredID'];
    const mapSeed = opened['mapSeed'];
    const saved = opened['core'];

    assert.ok(
      typeof historyID === 'string' &&
        (afterID === null || typeof afterID === 'string') &&
        typeof mapSeed === 'number' &&
        isJson(saved),
    );

    const core: ReturnType<typeof rules.createCore> =
      saved === null ? rules.createCore() : rules.readCore(saved);

    const page = await call('readRecords', { avatarID, lastStoredID: afterID, afterID: null });

    assert.ok(isRecord(page) && page['kind'] === 'page' && page['nextID'] === null);

    const records = new Map<string, Stated['core']>();

    for (const row of readRows(page['records'])) {
      const key = row['key'];
      const value = row['value'];

      assert.ok(isRecord(key) && typeof key['id'] === 'string' && isJson(value));
      records.set(key['id'], value);
    }

    const context: ApplyInput = {
      avatarID,
      mapSeed,
      content,
      version: 1,
      stage: null,
      records: { read: (key) => records.get(key.id) },
      facts: { read: (key) => (key.id === nodeID ? fact : undefined) },
    };

    const draft = rules.completeDraft(context, core, {
      kind: 'open-stage',
      body: {
        run: core.runBreak ? { kind: 'next' } : { kind: 'start', activityID, nodeID },
        marks: [],
        worn: {},
      },
    });

    const start: RuleAnswer = rules.applyEntry(context, core, draft);

    assert.ok(start.kind === 'applied' && start.core.openStage);

    const active = start.core.openStage;
    const fields = { avatarID, historyID, version: 1, deviceAtMs: 1_700_000_000_000 + attempt };

    const opening = buildEntry({
      ...fields,
      ...draft,
      previousID: afterID ?? historyID,
      role: 'opens',
      facts: [{ id: `revealed-node:${nodeID}`, hash: hashFact({ ...fact }) }],
      playedMs: start.playedMs,
      stated: buildStated(start),
    });

    const stage = rules.createStage(active.input);
    const steps: Array<Step> = [];

    for (const step of stage.advance(active.input.maximumMs)) {
      steps.push(
        buildStep({ ...step, openEntryID: opening.id, previousID: steps.at(-1)?.id ?? opening.id }),
      );
    }

    for (const put of start.puts) {
      records.set(put.key.id, put.value);
    }

    const body = {
      stageID: active.id,
      end: 'ended',
      atMs: active.input.maximumMs,
      lastStepID: steps.at(-1)?.id ?? null,
    };

    const end = rules.applyEntry({ ...context, stage }, start.core, { kind: 'close-stage', body });

    assert.ok(end.kind === 'applied');

    const stated = buildStated(end);
    const claimed = mode === 'mismatch' ? { ...stated, core: { xp: end.core.xp + 1 } } : stated;

    const close = buildEntry({
      ...fields,
      previousID: opening.id,
      kind: 'close-stage',
      body,
      role: 'closes',
      facts: [],
      playedMs: end.playedMs,
      stated: claimed,
    });

    const links = [
      { kind: 'entry', entry: opening },
      ...steps.map((step) => ({ kind: 'step', step })),
      { kind: 'entry', entry: close },
    ];

    const delivery = { avatarID, historyID, deviceID, afterID, links, plan: null, rights: [] };
    const interrupt = mode === 'restart' && attempt === 0;

    if (journey.duringFight && attempt === 0) {
      const begun = await call('deliver', {
        ...delivery,
        links: [{ kind: 'entry', entry: opening }],
      });

      assert.ok(isRecord(begun) && begun['lastStoredID'] === opening.id);

      await journey.duringFight();
    }

    if (interrupt) {
      await services.kill('replay');

      const prefix = { kind: 'entry', entry: opening };

      const replacement = {
        ...fields,
        ...draft,
        role: 'opens' as const,
        previousID: opening.id,
        stated: buildStated(start),
      };

      const long = buildEntry({ ...replacement, playedMs: 7_200_001, facts: [] });

      const oversized = buildEntry({
        ...replacement,
        playedMs: 1,
        body: 'x'.repeat(30_000),
        facts: [],
      });

      await call('deliver', { ...delivery, links: Array.from({ length: 501 }, () => prefix) }, 400);

      await call(
        'deliver',
        {
          ...delivery,
          links: Array.from({ length: 10 }, () => ({ kind: 'entry', entry: oversized })),
        },
        400,
      );

      const before = await call('openAvatar', request);

      assert.ok(isRecord(before) && before['lastStoredID'] === afterID);

      const missing = buildEntry({
        ...replacement,
        playedMs: 0,
        facts: [{ id: 'revealed-node:0_1', hash: opening.result }],
      });

      await services.kill('keys');

      const arrived = Promise.withResolvers<void>();

      const keysURL = new URL(services.current('keys').url);

      const silent = Bun.serve({
        hostname: '127.0.0.1',
        port: Number(keysURL.port),
        fetch() {
          arrived.resolve();

          return new Promise<Response>(() => {});
        },
      });

      try {
        const pending = call('deliver', {
          ...delivery,
          links: [prefix, { kind: 'entry', entry: missing }],
        });

        await Promise.race([
          arrived.promise,
          pending.then(() => {
            throw new Error('Expected a node key request');
          }),
        ]);

        const during = await call('openAvatar', request);

        assert.ok(isRecord(during) && during['lastStoredID'] === opening.id);

        const wait = await pending;

        assert.ok(
          isRecord(wait) && isRecord(wait['outcome']) && wait['outcome']['kind'] === 'wait',
        );
      } finally {
        await silent.stop(true);
        await services.restart('keys');
      }

      const late = buildStep({
        openEntryID: opening.id,
        previousID: opening.id,
        atMs: 7_200_001,
        result: opening.result,
      });

      const stepReply = await call('deliver', {
        ...delivery,
        links: [prefix, { kind: 'step', step: late }],
      });

      assert.ok(isRecord(stepReply) && stepReply['lastStoredID'] === opening.id);

      assert.deepEqual(stepReply['outcome'], {
        kind: 'never',
        fromID: late.id,
        reason: 'stage-too-long',
      });

      const refused = await call('deliver', {
        ...delivery,
        links: [prefix, { kind: 'entry', entry: long }],
      });

      assert.ok(isRecord(refused) && refused['lastStoredID'] === opening.id);

      assert.deepEqual(refused['outcome'], {
        kind: 'never',
        fromID: long.id,
        reason: 'stage-too-long',
      });
    }

    for (let send = 0; send < 2; send++) {
      const reply = await deliverInTime(services, () => call('deliver', delivery));

      assert.ok(isRecord(reply) && isRecord(reply['outcome']));
      assert.equal(reply['outcome']['kind'], 'landed');
      assert.equal(reply['lastStoredID'], close.id);

      if (mode === 'landed') {
        return close.id;
      }

      if (interrupt && send === 0) {
        const waiting = await call('openAvatar', request);

        assert.ok(isRecord(waiting) && isRecord(waiting['news']));
        assert.equal(waiting['news']['isHeld'], false);
        assert.equal(waiting['news']['settledID'], null);

        const unpaid = await call('readRewards', { avatarID, cursor: null });

        assert.deepEqual(unpaid, {
          kind: 'page',
          rewards: [],
          nextCursor: null,
        });

        await services.kill('game');
        await services.restart('replay');
        await services.restart('game');
      }
    }

    const deadline = Date.now() + 4000;

    for (;;) {
      const current = await call('openAvatar', request);

      assert.ok(isRecord(current) && isRecord(current['news']));

      if (
        (mode === 'mismatch' || mode === 'invalid-figure') &&
        current['news']['isHeld'] === true
      ) {
        assert.equal(current['news']['settledID'], opening.id);

        return null;
      }

      assert.equal(current['news']['isHeld'], false);

      if (current['news']['settledID'] === close.id) {
        break;
      }

      assert.ok(Date.now() < deadline, 'Close did not settle');

      await new Promise<void>((resolve) => {
        setTimeout(resolve, 20);
      });
    }

    const paid = await call('readRewards', { avatarID, cursor: null });

    assert.ok(isRecord(paid) && paid['kind'] === 'page' && paid['nextCursor'] === null);

    if (interrupt) {
      await services.kill('game');
      await services.restart('game');

      const resent = await call('deliver', delivery);

      assert.ok(isRecord(resent) && isRecord(resent['outcome']));
      assert.equal(resent['outcome']['kind'], 'landed');

      const restartedRewards = await call('readRewards', { avatarID, cursor: null });

      assert.deepEqual(restartedRewards, paid);
    }

    const matches = readRows(paid['rewards']).filter((row) => row['entryID'] === close.id);

    assert.equal(matches.length, 1);

    const [reward] = matches;

    assert.ok(reward);
    assert.equal(reward['xp'], end.core.xp - core.xp);

    const items = readRows(reward['items']);

    // an example can add a line to its item, and the starting recipe takes swords alone
    const item = items.find((row) => mode !== 'example' || isSwordWithRoom(row));

    if (item) {
      const id = item['id'];

      assert.ok(typeof id === 'string');

      const goods = await call('readGoods', { avatarID, afterID: null });

      assert.ok(isRecord(goods));

      const owned = readRows(goods['gear']).find(
        (row) => isRecord(row['item']) && row['item']['id'] === id,
      );

      assert.deepEqual(owned, { kind: 'free', item });

      return id;
    }

    if (mode === 'example') {
      return null;
    }
  }

  throw new Error('No paid item after 12 settled fights');
}

// The game takes no more play than the time that has passed, and a journey sends whole fights at once.
// So this moves the services' clock on by what the game asks it to wait.
// The opening can wait for time of its own, and then the close.
async function deliverInTime(
  services: Services,
  deliver: () => Promise<unknown>,
  waits = 2,
): Promise<unknown> {
  const reply = await deliver();

  const outcome = isRecord(reply) ? reply['outcome'] : null;

  if (
    waits === 0 ||
    !isRecord(outcome) ||
    outcome['reason'] !== 'not-enough-time' ||
    typeof outcome['retryAfterMs'] !== 'number'
  ) {
    return reply;
  }

  passExampleTime(services.directory, outcome['retryAfterMs']);

  return deliverInTime(services, deliver, waits - 1);
}

function isSwordWithRoom(item: Record<string, unknown>) {
  const affixes = item['affixes'];

  return (
    item['class'] === 'sword' && Array.isArray(affixes) && affixes.length < Number(item['slots'])
  );
}

function readRows(value: unknown): ReadonlyArray<Record<string, unknown>> {
  assert.ok(Array.isArray(value) && value.every((row) => isRecord(row)));

  return value;
}

function buildStated(answer: Extract<RuleAnswer, { kind: 'applied' }>): Stated {
  const core = answer.core;
  const pay = answer.pay;

  assert.ok(isJson(core) && isJson(pay));

  return { core, pay, puts: answer.puts.map((put) => ({ key: { ...put.key }, value: put.value })) };
}
