import assert from 'node:assert/strict';
import { join } from 'node:path';
import { z } from 'zod';
import { checkWorld } from './check-world.ts';
import type { DevicePlayer } from './create-device-player.ts';
import { createDevicePlayer } from './create-device-player.ts';
import type { PlainStep } from './create-step-runner.ts';
import { createStepRunner } from './create-step-runner.ts';
import { earnPay } from './src/commands/earn-pay.ts';
import { waitForPay } from './src/commands/wait-for-pay.ts';
import { readStable } from './src/observations/read-stable.ts';
import { isEffective } from './src/steps/is-effective.ts';
import { isPlayable } from './src/steps/is-playable.ts';
import type { Step } from './src/steps/step-schema.ts';
import { stepSchema } from './src/steps/step-schema.ts';
import type { WorldKind } from './src/types.ts';
import { startWorld } from './start-world.ts';

export const runSchema = z.object({
  kind: z.enum(['offline', 'online']),
  seed: z.int(),
  steps: z.array(stepSchema),
  hasProcesses: z.boolean().optional(),
  trace: z.boolean().optional(),
});

const STALLED = Symbol('stalled');
const stuckSchema = z.looseObject({ kind: z.literal('stuck') });

// an armed kill or a lost reply can strike each try, and each strikes once
const ONLINE_TRIES = 8;

interface Options {
  // online when nothing says so
  kind?: WorldKind;
  seed: number;
  hasProcesses?: boolean | undefined;
}

export async function createWorld(options: Options) {
  const worldKind = options.kind ?? 'online';
  const seed = options.seed;

  const world = await startWorld(seed, {
    kind: worldKind,
    hasProcesses: options.hasProcesses === true,
  });

  const players = {
    laptop: createDevicePlayer(world, world.laptop),
    phone: createDevicePlayer(world, world.phone),
  };

  const run = createStepRunner(world, players);

  const readCore = async () => {
    if (world.readRow().deviceID === null) {
      return null;
    }

    const avatar = await world.read();

    return avatar.core;
  };

  const read = async () => {
    const row = world.readRow();

    return {
      atMs: world.now(),
      lostReplies: world.lostReplies(),
      delayed: world.delayed(),
      restarts: [...world.restarts],
      player: {
        clears: world.clears.filter((clear) => clear.place !== null),

        // null while the player is signed in nowhere
        core: await readCore(),
        held: row.isHeld,
        settledID: row.settledID,
        goods: await world.goods(),
        rewards: await world.scan(),
      },
      devices: { laptop: await players.laptop.read(), phone: await players.phone.read() },
    };
  };

  const parse = (input: unknown) => {
    const step = stepSchema.parse(input);

    assert.ok(isPlayable(worldKind, step), `An offline world has no ${step.kind}`);

    if (step.kind === 'pass-time') {
      assert.ok(Number.isSafeInteger(world.now() + step.ms));
    }

    return step;
  };

  try {
    await players.laptop.open();
    await players.laptop.close();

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

    // counts the held step once its answer comes
    let countHeld: ((answer: unknown) => void) | undefined;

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

          const answer = await held;

          countHeld?.(answer);
          countHeld = undefined;
        }

        world.releaseReply();
      }

      await world.recover();

      for (const player of Object.values(players)) {
        await player.endSession();

        if (player.seat.killed()) {
          await player.close();
        }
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

    const runWithDelay = async (step: PlainStep) => {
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

    const addEffect = (kind: Step['kind']) => {
      effects.set(kind, (effects.get(kind) ?? 0) + 1);
    };

    const look = (player: DevicePlayer) => ({
      isOpen: player.active() !== undefined,
      isConnected: player.seat.connected(),
      settlements: world.settlements.length,
      batches: world.batches.filter((batch) => batch.feature !== undefined).length,
    });

    // The device online with its tab open, or null once it is signed out.
    const stayOnline = async (player: DevicePlayer) => {
      const seat = player.seat;

      world.disarmDelay();

      for (let tries = 0; tries < ONLINE_TRIES; tries++) {
        await resume();

        if (!seat.isSignedIn()) {
          return null;
        }

        const isNew = player.active() === undefined || !seat.connected();

        seat.connect(true);

        await player.open();

        const account = await player.readAccount();

        // the player stays after a sign-out that got no answer, or repeats it once they play elsewhere
        if (account?.isLeaving === true) {
          await (world.signIns.at(-1) === seat.name ? player.signIn() : player.signOut());
        }

        if (isNew) {
          await player.active()?.askForNews();
        }

        await resume();

        const active = player.active();

        const ready = await player.readAccount();

        if (active && ready?.playingAvatarID === world.id && !ready.isLeaving) {
          return active;
        }

        // the next try follows a lost reply, which a device asks again after a while
        await world.passTime(1000);
      }

      throw new Error('The device never came online');
    };

    const openOnline = async (player: DevicePlayer) => {
      for (let tries = 0; tries < ONLINE_TRIES; tries++) {
        const active = await stayOnline(player);

        if (active) {
          return active;
        }

        player.seat.connect(true);

        await player.signIn();
      }

      throw new Error('The player never signed in');
    };

    const playOnline = async (player: DevicePlayer, kind: 'earn-pay' | 'wait-for-pay') => {
      const wait = () =>
        waitForPay({ world, seat: player.seat, stayOnline: () => stayOnline(player) });

      if (kind === 'earn-pay') {
        return earnPay({
          world,
          store: player.seat.store,
          openOnline: () => openOnline(player),
          readStage: player.readStage,
          waitForPay: wait,
        });
      }

      return { kind: await wait() };
    };

    const runStep = async (step: Step) => {
      number++;

      const named = 'device' in step ? step.device : undefined;
      const player = players[named ?? world.signIns.at(-1) ?? 'laptop'];
      const before = look(player);
      const earlier = pending;

      const answer = await (step.kind === 'earn-pay' || step.kind === 'wait-for-pay'
        ? playOnline(player, step.kind)
        : runWithDelay(step));

      if (isEffective(step.kind, before, look(player), answer)) {
        addEffect(step.kind);
      } else if (pending && pending !== earlier) {
        // steps played since may have moved goods of their own, so only the answer counts
        countHeld = (held) => {
          if (isEffective(step.kind, before, before, held)) {
            addEffect(step.kind);
          }
        };
      }

      const failures = await check('now');

      if (stuckSchema.safeParse(answer).success) {
        failures.add('stuck');
      }

      if (failures.size > 0) {
        duringPlay.push({ step: number, rules: ruleOrder.filter((rule) => failures.has(rule)) });
      }

      return answer;
    };

    // Ends the play of one device and sends all of it, or lets the device hear that it lost the account.
    const finishPlay = async (player: DevicePlayer) => {
      for (let attempt = 0; attempt < 4; attempt++) {
        const active = await stayOnline(player);

        if (!active) {
          return;
        }

        await active.askForNews();

        await resume();
        await run({ kind: 'leave-fight', device: player.seat.name });
        await resume();
        await run({ kind: 'settle' });
        await resume();

        const unsent = await player.seat.unsent();

        if (player.active() && unsent.fights === 0) {
          return;
        }
      }
    };

    const rest = async () => {
      world.disarmDelay();

      await resume();

      // the device that holds the account sends its play before the other one can take it
      const order =
        world.readRow().deviceID === 'phone'
          ? [players.phone, players.laptop]
          : [players.laptop, players.phone];

      for (const player of order) {
        await finishPlay(player);
      }

      if (world.readRow().deviceID === null) {
        await openOnline(players.laptop);
        await finishPlay(players.laptop);
      }

      const failures = await check('at-rest');

      return ruleOrder.filter((rule) => failures.has(rule));
    };

    return {
      kind: worldKind,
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
      reports: world.reports,
      accountID: world.accountID,
      avatarID: world.id,
      readTables: world.readTables,

      // the calls below go straight to the services, past every device
      deliveries: world.deliveries,
      wrongProofs: world.wrongProofs,
      callGame: world.callGame,
      callFeature: world.callFeature,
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
const deviceState = z.looseObject({ unsent: z.json() });
const rewardsSchema = z.array(z.json());

const stateSchema = z.looseObject({
  lostReplies: z.int(),
  restarts: z.array(z.string()),
  player: z.looseObject({ rewards: rewardsSchema }),
  devices: z.looseObject({ laptop: deviceState, phone: deviceState }),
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
  kind: WorldKind;
  seed: number;
  steps: ReadonlyArray<Step>;
  hasProcesses?: boolean | undefined;
  trace?: boolean | undefined;
}

// a replay's own process takes about a second to start, a fifth of a test's 5 s on CI
export async function playRun(run: Run) {
  const world = await createWorld(run);

  try {
    const answers = [];

    for (const step of run.steps) {
      const answer = await world.run(world.parse(step));

      answers.push(answer);
    }

    const rules = await world.rest();

    const trace =
      run.trace === true ? { answers, saves: world.saves(), state: await world.read() } : undefined;

    return {
      rules,
      duringPlay: world.duringPlay.length > 0 ? world.duringPlay : undefined,
      trace,
    };
  } finally {
    await world.stop();
  }
}

const REPLAY_LIMIT_MS = 60_000;

export async function replay(run: Run) {
  const start = performance.now();

  const child = Bun.spawn([process.execPath, join(import.meta.dir, 'replay.ts')], {
    env: process.env,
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
