import type { FeatureExample } from '@vers/feature';
import type { createWorld } from '../../create-world';
import { waitForReports } from '../observations/wait-for-reports';
import type { Step } from '../steps/step-schema';
import { stepSchema } from '../steps/step-schema';

type PlayedWorld = Awaited<ReturnType<typeof createWorld>>;

// Plays a feature's example, and gives everything that crossed between the parts and every row that
// the features kept.
export async function playExample(world: PlayedWorld, example: FeatureExample) {
  const answers: Array<unknown> = [];

  await world.run({ kind: 'open-tab', device: 'laptop' });

  const needsItem = JSON.stringify(example.steps).includes('"drop-0"');

  for (const step of example.steps) {
    if (step.kind === 'call') {
      if (needsItem) {
        await winItem(world);
      }

      await waitForReports(world);
    }

    const answer = await world.run(buildStep(step));

    answers.push(answer);
  }

  const rules = await world.rest();

  await waitForReports(world);

  const tables = world.readTables('features');

  // it counts the starts of the process
  delete tables['process'];

  // the kit removes a read report on its next pass, in real time. What each one did is in the rows
  delete tables['feature_reports'];

  const left = {
    answers,
    tables,
    reports: world.reports,
    batches: world.batches,

    // an offline game pays at once, so the device groups the same play into other deliveries
    sent: world.deliveries.flatMap((delivery) =>
      delivery.input.links.map((link) => ({ link, outcome: delivery.reply.outcome })),
    ),
  };

  // online and offline have accounts of their own, and here both stand for the same player
  // online, the player waits longer for each pay, so the next fight starts at a later time
  const text = JSON.stringify(left, (key, value: unknown) =>
    key === 'deviceAtMs' ? undefined : value,
  );

  const renamed: unknown = JSON.parse(text.replaceAll(world.accountID, 'the account'));

  return { rules, left: renamed };
}

// an example can sell or wear the first item that the avatar won, and a wolf rarely drops one
const MOST_FIGHTS = 40;

async function winItem(world: PlayedWorld) {
  for (let fights = 0; fights < MOST_FIGHTS; fights++) {
    const state = await world.read();

    if (state.player.rewards.some((reward) => reward.items.length > 0)) {
      return;
    }

    await world.run({ kind: 'earn-pay' });
  }

  throw new Error(`No item after ${MOST_FIGHTS} fights`);
}

function buildStep(step: FeatureExample['steps'][number]): Step {
  if (step.kind === 'call') {
    return stepSchema.parse({ ...step, device: 'laptop' });
  }

  if (step.kind !== 'fight') {
    return stepSchema.parse(step);
  }

  if (step.activityID !== 'map-fight' || step.nodeID !== '0_0') {
    throw new Error(`No step fights ${step.activityID} at ${step.nodeID}`);
  }

  return { kind: 'earn-pay' };
}
