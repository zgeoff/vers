import type { FeatureCall } from '@vers/feature-contract';
import { isRecord } from '@zgeoff/std';
import type { DevicePlayer } from './create-device-player.ts';
import { leaveFight } from './src/commands/leave-fight.ts';
import { settlePlay } from './src/commands/settle-play.ts';
import { shipUpdate } from './src/commands/ship-update.ts';
import { wearItem } from './src/commands/wear-item.ts';
import { readStable } from './src/observations/read-stable.ts';
import type { Step } from './src/steps/step-schema.ts';
import type { DeviceName } from './src/types.ts';
import type { World } from './start-world.ts';

// what a step sends to name the first item that the avatar won
const FIRST_DROP = 'drop-0';

// a step that waits for pay needs the device online, which the world sees to
export type PlainStep = Exclude<Step, { kind: 'earn-pay' | 'wait-for-pay' }>;

type DeviceStep = Extract<PlainStep, { device: DeviceName }>;

type WorldStep = Exclude<PlainStep, DeviceStep>;

// Runs one step, and gives the answer that a player would see, or null when the step isn't a player's.
export function createStepRunner(
  world: World,
  players: Readonly<Record<DeviceName, DevicePlayer>>,
) {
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

  const callFeature = async (player: DevicePlayer, step: Extract<DeviceStep, { kind: 'call' }>) => {
    if (!player.seat.connected()) {
      return { kind: 'refused', reason: 'needs-connection' };
    }

    const input = await resolveDrop(step.sent);

    const result = await player.seat.request(() =>
      world.callFeature(step.feature, step.name, input),
    );

    if (result.kind !== 'answered') {
      return null;
    }

    const answer = result.value;

    if (answer.kind !== 'answered') {
      return { kind: 'refused', reason: answer.kind };
    }

    // a feature's page does the same, so the next start names a mark that the call gave
    if (isRecord(answer.answer) && answer.answer['kind'] === 'done') {
      await player.active()?.askForNews();
    }

    return answer;
  };

  const askOpen = async () => {
    for (const player of Object.values(players)) {
      await player.active()?.askForNews();
    }
  };

  const runWorldStep = async (step: WorldStep) => {
    if (step.kind === 'lose-reply' || step.kind === 'delay-reply') {
      world.armReply(step.kind);
    } else if (step.kind === 'kill-service') {
      await world.killService(step.service, step.afterSaves);
    } else if (step.kind === 'ship-update') {
      return shipUpdate(world, step.part);
    } else if (step.kind === 'pass-time') {
      await world.passTime(step.ms);

      await new Promise((resolve) => {
        setImmediate(resolve);
      });
    } else {
      await askOpen();
      await settlePlay(world);
      await askOpen();
    }

    return null;
  };

  const runDeviceStep = async (player: DevicePlayer, step: DeviceStep) => {
    if (step.kind === 'sign-in') {
      return player.signIn();
    }

    if (step.kind === 'sign-out') {
      return player.signOut();
    }

    const device = player.active();

    if (step.kind === 'leave-fight') {
      const stage = device ? await player.readStage() : null;

      return device ? leaveFight(device, world.id, stage) : player.refuse();
    }

    if (
      step.kind !== 'call' &&
      step.kind !== 'start-fight' &&
      step.kind !== 'wear' &&
      step.kind !== 'go-on' &&
      step.kind !== 'end-run' &&
      step.kind !== 'set-at-break'
    ) {
      return runSeatStep(player, step);
    }

    if (!device) {
      return player.refuse();
    }

    if (step.kind === 'call') {
      return callFeature(player, step);
    }

    if (step.kind === 'set-at-break') {
      return device.setAtBreak(step.to);
    }

    if (step.kind === 'end-run') {
      return device.endRun({ avatarID: world.id });
    }

    if (step.kind === 'go-on') {
      return device.startStage({
        avatarID: world.id,
        run: { kind: 'next' },
        leavesStageID: null,
      });
    }

    if (step.kind === 'start-fight') {
      return device.startStage({
        avatarID: world.id,
        run: { kind: 'start', nodeID: `${step.place}_0`, activityID: 'map-fight' },
        leavesStageID: null,
      });
    }

    const rewards = step.item === 'none' ? [] : await readStable(world.scan, world.recover);

    return wearItem(device, world.id, step, rewards);
  };

  return (step: PlainStep) =>
    'device' in step ? runDeviceStep(players[step.device], step) : runWorldStep(step);
}

// what the player can do at a device whether or not its tab is open
async function runSeatStep(player: DevicePlayer, step: DeviceStep) {
  const seat = player.seat;

  if (step.kind === 'kill-tab') {
    seat.killTab(step.afterSaves);
  } else if (step.kind === 'lose-delivery-reply') {
    seat.loseNextReply();
  } else if (step.kind === 'open-tab') {
    await player.open();

    return seat.isSignedIn() ? null : player.refuse();
  } else if (step.kind === 'close-tab') {
    await player.close();
  } else if (step.kind === 'set-connection') {
    seat.connect(step.to === 'on');

    if (step.to === 'on') {
      await player.active()?.askForNews();
    }
  }

  return null;
}
