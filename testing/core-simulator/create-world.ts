import assert from 'node:assert/strict';
import { join } from 'node:path';
import type { Device } from '@vers/device';
import type { FeatureCall } from '@vers/feature-contract';
import { isRecord } from '@zgeoff/std';
import { z } from 'zod';
import { checkWorld } from './check-world.ts';
import { earnPay } from './src/commands/earn-pay.ts';
import { leaveFight } from './src/commands/leave-fight.ts';
import { settlePlay } from './src/commands/settle-play.ts';
import { waitForPay } from './src/commands/wait-for-pay.ts';
import { wearItem } from './src/commands/wear-item.ts';
import { readStable } from './src/observations/read-stable.ts';
import { isEffective } from './src/steps/is-effective.ts';
import type { Step } from './src/steps/step-schema.ts';
import { stepSchema } from './src/steps/step-schema.ts';
import { startWorld } from './start-world.ts';

// what a step sends to name the first item that the avatar won
const FIRST_DROP = 'drop-0';

export const runSchema = z.object({
  kind: z.literal('online'),
  seed: z.int(),
  steps: z.array(stepSchema),
  trace: z.boolean().optional(),
});

const STALLED = Symbol('stalled');
const stuckSchema = z.looseObject({ kind: z.literal('stuck') });

interface Options {
  seed: number;
}

export async function createWorld(options: Options) {
  const seed = options.seed;

  const world = await startWorld(seed);

  let device: Device | undefined;

  const open = async () => {
    if (device) {
      return;
    }

    device = await world.open();

    const chosen = await device.chooseAvatar(world.id);

    // a tab can die while it opens, and `resume` closes it
    assert.ok(chosen.kind === 'chosen' || world.killed(), JSON.stringify(chosen));
  };

  const close = async () => {
    await world.close();

    device = undefined;
  };

  const stage = async () => {
    const saved = await world.store.readAvatar(world.id);

    assert.ok(saved);

    const play = saved.play;

    if (!play.openStage) {
      return null;
    }

    const loaded = await world.loader.load(play.openStage.version.number);

    assert.equal(loaded.kind, 'loaded');

    return loaded.rules.readCore(play.core).openStage;
  };

  const read = async () => {
    const avatar = await world.read();
    const local = await world.store.readAvatar(world.id);

    assert.ok(local);

    const frame = world.frame();

    const current = await stage();

    return {
      atMs: world.now(),
      lostReplies: world.lostReplies(),
      delayed: world.delayed(),
      restarts: [...world.restarts],
      player: {
        clears: world.clears.filter((row) => row.place !== null),
        core: avatar.core,
        held: avatar.news.isHeld,
        settledID: avatar.news.settledID,
        goods: await world.goods(),
        rewards: await world.scan(),
      },
      devices: {
        laptop: {
          isSignedIn: true,
          status: world.status(),
          fight:
            current && frame?.stageID === current.id
              ? { stageID: current.id, atMs: frame.frame.atMs }
              : null,
          xp:
            local.play.core === null
              ? null
              : z.object({ xp: z.number() }).parse(local.play.core).xp,
          unsent: await world.unsent(),
          told: world.told,
        },
      },
    };
  };

  const parse = (input: unknown) => {
    const step = stepSchema.parse(input);

    if (step.kind === 'pass-time') {
      assert.ok(Number.isSafeInteger(world.now() + step.ms));
    }

    return step;
  };

  const resolveDrop = async (sent: FeatureCall['input']): Promise<FeatureCall['input']> => {
    if (!isRecord(sent) || !Object.values(sent).includes(FIRST_DROP)) {
      return sent;
    }

    const rewards = await readStable(world.scan, world.recover);

    const [first] = rewards.flatMap((reward) => reward.items);

    return Object.fromEntries(
      Object.entries(sent).map(([key, value]) => [
        key,
        first && value === FIRST_DROP ? first.id : value,
      ]),
    );
  };

  const run = async (step: Step) => {
    if (step.kind === 'call') {
      if (!device) {
        return { kind: 'refused', reason: 'no-avatar-chosen' };
      }

      if (!world.connected()) {
        return { kind: 'refused', reason: 'needs-connection' };
      }

      const input = await resolveDrop(step.sent);
      const result = await world.reply(() => world.callFeature(step.feature, step.name, input));

      if (result.kind !== 'answered') {
        return null;
      }

      const answer = result.value;

      return answer.kind === 'answered' ? answer : { kind: 'refused', reason: answer.kind };
    } else if (step.kind === 'lose-reply' || step.kind === 'delay-reply') {
      world.armReply(step.kind);
    } else if (step.kind === 'kill-tab') {
      world.killTab(step.afterSaves);
    } else if (step.kind === 'kill-service') {
      await world.killService(step.service, step.afterSaves);
    } else if (step.kind === 'lose-delivery-reply') {
      world.loseNextReply();
    } else if (step.kind === 'open-tab') {
      await open();
    } else if (step.kind === 'close-tab') {
      await close();
    } else if (step.kind === 'start-fight') {
      if (device) {
        return device.startStage({
          avatarID: world.id,
          run: { kind: 'start', nodeID: `${step.place}_0`, activityID: 'map-fight' },
          leavesStageID: null,
        });
      }

      return { kind: 'refused', reason: 'no-avatar-chosen' };
    } else if (step.kind === 'leave-fight') {
      const fight = device ? await stage() : null;

      return leaveFight(device, world.id, fight);
    } else if (step.kind === 'set-connection') {
      world.connect(step.to === 'on');

      if (device && step.to === 'on') {
        await device.askForNews();
      }
    } else if (step.kind === 'pass-time') {
      await world.passTime(step.ms);

      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    } else if (step.kind === 'wear') {
      if (!device) {
        return { kind: 'refused', reason: 'no-avatar-chosen' };
      }

      const rewards = step.item === 'none' ? [] : await readStable(world.scan, world.recover);

      return wearItem(device, world.id, step, rewards);
    } else if (step.kind === 'settle') {
      if (device) {
        await device.askForNews();
      }

      await settlePlay(world);

      if (device) {
        await device.askForNews();
      }
    }

    return null;
  };

  try {
    await open();
    await close();

    const check = async (when: 'now' | 'at-rest') => {
      const result = await readStable(() => checkWorld(world, when), world.recover);

      return new Set(result.map((failure) => failure.rule));
    };

    const ruleOrder = [
      'fight-paid-twice',
      'fight-half-paid',
      'goods-wrong',
      'landed-on-ended-history',
      'loss-untold',
      'stuck',
    ];

    const duringPlay: Array<{ step: number; rules: Array<string> }> = [];
    let number = 0;
    let releaseAt = 0;
    let pending: Promise<unknown> | undefined;

    const resume = async () => {
      world.releaseReply();

      // a later step may have asked for another delay, which then holds the same task again
      while (pending) {
        const held = pending;

        const isDone = await Promise.race([
          held.then(() => true),
          world.waitForDelay().then(() => false),
        ]);

        if (isDone) {
          pending = undefined;
        }

        world.releaseReply();
      }

      await world.recover();

      if (world.killed()) {
        await close();
      }
    };

    const runUntilHeld = async (task: ReturnType<typeof run>) => {
      const answer = await Promise.race([task, world.waitForDelay()]);

      if (world.delayed()) {
        pending = task;
        releaseAt = number + 2;
      } else {
        await resume();
      }

      return answer;
    };

    const runWithDelay = async (step: Step) => {
      if (pending && number < releaseAt) {
        const played = run(step);

        const first = await Promise.race([played, waitForStall()]);

        if (first !== STALLED) {
          return first;
        }

        // the step waits for the very answer that is held
        await resume();

        return runUntilHeld(played);
      }

      await resume();

      return runUntilHeld(run(step));
    };

    const effects = new Map<Step['kind'], number>();

    const look = () => ({
      isOpen: device !== undefined,
      isConnected: world.connected(),
      settlements: world.settlements.length,
      batches: world.batches.filter((batch) => batch.feature !== undefined).length,
    });

    const stayOpen = async () => {
      await resume();
      await open();

      // each armed kill strikes once, so the second tab lives
      await resume();
      await open();

      assert.ok(device);

      return device;
    };

    const openOnline = async () => {
      world.disarmDelay();

      const active = await stayOpen();

      if (!world.connected()) {
        world.connect(true);

        await active.askForNews();
      }

      return active;
    };

    const playOnline = async (kind: 'earn-pay' | 'wait-for-pay') => {
      if (kind === 'earn-pay') {
        return earnPay({
          world,
          openOnline,
          readStage: stage,
          waitForPay: () => waitForPay(world, stayOpen),
        });
      }

      return { kind: await waitForPay(world, stayOpen) };
    };

    const runStep = async (step: Step) => {
      number++;

      const before = look();
      const waits = step.kind === 'earn-pay' || step.kind === 'wait-for-pay' ? step.kind : null;

      const answer = await (waits ? playOnline(waits) : runWithDelay(step));

      if (isEffective(step.kind, before, look(), answer)) {
        effects.set(step.kind, (effects.get(step.kind) ?? 0) + 1);
      }

      const failures = await check('now');

      if (waits && stuckSchema.safeParse(answer).success) {
        failures.add('stuck');
      }

      if (failures.size > 0) {
        duringPlay.push({ step: number, rules: ruleOrder.filter((rule) => failures.has(rule)) });
      }

      return answer;
    };

    const isOpen = () => device !== undefined;

    const rest = async () => {
      world.disarmDelay();

      await resume();

      world.connect(true);

      for (let attempt = 0; attempt < 4; attempt++) {
        await open();

        const active = device;

        assert.ok(active);

        await active.askForNews();

        await resume();

        if (!isOpen()) {
          continue;
        }

        await run({ kind: 'leave-fight', device: 'laptop' });
        await resume();

        if (!isOpen()) {
          continue;
        }

        await run({ kind: 'settle' });
        await resume();

        const unsent = await world.unsent();

        if (isOpen() && unsent.fights === 0) {
          break;
        }
      }

      const failures = await check('at-rest');

      return ruleOrder.filter((rule) => failures.has(rule));
    };

    return {
      seed,
      parse,
      run: runStep,
      duringPlay,

      // how often each kind of step took effect
      effects: () => ({ ...Object.fromEntries(effects), ...world.strikes() }),
      rest,
      read,
      async stop() {
        try {
          await resume();
        } finally {
          await world.stop();
        }
      },
      saves: () => structuredClone(world.commits),
      batches: world.batches,
    };
  } catch (error) {
    await world.stop();

    throw error;
  }
}

// a step that runs takes a few milliseconds of real time, so this one can only be waiting
const STALLED_MS = 1000;

async function waitForStall(): Promise<typeof STALLED> {
  await Bun.sleep(STALLED_MS);

  return STALLED;
}

const traceLink = z.looseObject({
  kind: z.string(),
  entry: z.looseObject({ role: z.string() }).optional(),
});

const writeSchema = z.looseObject({ links: z.array(traceLink) });
const saveSchema = z.looseObject({ write: writeSchema });
const laptopState = z.looseObject({ unsent: z.json() });
const rewardsSchema = z.array(z.json());

const stateSchema = z.looseObject({
  lostReplies: z.int(),
  restarts: z.array(z.string()),
  player: z.looseObject({ rewards: rewardsSchema }),
  devices: z.looseObject({ laptop: laptopState }),
});

const traceSchema = z.looseObject({
  answers: z.array(z.json()),
  saves: z.array(saveSchema),
  state: stateSchema,
});

const findingSchema = z.object({ step: z.int().positive(), rules: z.array(z.string()) });

const responseSchema = z.object({
  rules: z.array(z.string()),
  duringPlay: z.array(findingSchema).optional(),
  trace: traceSchema.optional(),
});

interface Run {
  kind: 'online';
  seed: number;
  steps: ReadonlyArray<Step>;
  trace?: boolean;
}

const REPLAY_LIMIT_MS = 60_000;

export async function replay(run: Run) {
  const start = performance.now();

  const child = Bun.spawn([process.execPath, join(import.meta.dir, 'replay.ts')], {
    timeout: REPLAY_LIMIT_MS,
    killSignal: 'SIGKILL',
    stdin: new Blob([JSON.stringify(run)]),
    stdout: 'pipe',
    stderr: 'inherit',
  });

  const output = await child.stdout.text();

  if ((await child.exited) !== 0) {
    throw new Error('Replay failed');
  }

  const parsed = responseSchema.parse(JSON.parse(output));

  if (run.trace === true) {
    assert.ok(parsed.trace);
  }

  return { ...parsed, elapsedMs: performance.now() - start };
}
