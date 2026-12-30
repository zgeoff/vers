import { appendFile } from 'node:fs/promises';
import { BUNDLED_CONTENT_VERSION } from '@vers/content-version';
import { createDB } from '@vers/db';
import type { DB } from '@vers/db';
import { readLatestRelease, recordRelease } from '@vers/release-registry';
import type { ReleaseRow } from '@vers/release-registry';
import { toSettledResult } from '@zgeoff/std';
import { $ } from 'bun';
import { define } from 'gunshi';
import type { Args } from 'gunshi';
import type { Kysely } from 'kysely';
import invariant from 'tiny-invariant';
import { applyCutoverFinish } from '../deploy/apply-cutover-finish';
import { applyDeploy } from '../deploy/apply-deploy';
import { applyIPPostureActions } from '../deploy/apply-ip-posture-actions';
import { applyMachineSweepActions } from '../deploy/apply-machine-sweep-actions';
import { applyScheduledMachineActions } from '../deploy/apply-scheduled-machine-actions';
import { applySimVersionActions } from '../deploy/apply-sim-version-actions';
import { buildImageRef } from '../deploy/build-image-ref';
import { buildProviderAppName } from '../deploy/build-provider-app-name';
import { DEPLOY_APP_ARGS } from '../deploy/deploy-args';
import { DEPLOY_BOUNDS } from '../deploy/deploy-bounds';
import { findStaleReason } from '../deploy/find-stale-reason';
import { findUnrecordedGreenSHA } from '../deploy/find-unrecorded-green-sha';
import { formatFleetImageRef } from '../deploy/format-fleet-image-ref';
import { formatImageEnv } from '../deploy/format-image-env';
import { formatMachineTable } from '../deploy/format-machine-table';
import { imageRefsSchema } from '../deploy/image-refs';
import type { ImageRefs } from '../deploy/image-refs';
import { loadDeployManifest } from '../deploy/load-deploy-manifest';
import { PINNED_BUN_VERSION, loadEngineHash } from '../deploy/load-engine-hash';
import { pinImageRef } from '../deploy/pin-image-ref';
import { planCutoverFinish } from '../deploy/plan-cutover-finish';
import { planIPPosture } from '../deploy/plan-ip-posture';
import { planMachineSweep } from '../deploy/plan-machine-sweep';
import { planScheduledMachineActions } from '../deploy/plan-scheduled-machine-actions';
import { planSimVersionActions } from '../deploy/plan-sim-version-actions';
import { planUnrecordedCutoverFinish } from '../deploy/plan-unrecorded-cutover-finish';
import { readAppState } from '../deploy/read-app-state';
import { readChangesSince } from '../deploy/read-changes-since';
import { readCommitRelation } from '../deploy/read-commit-relation';
import { readFleetImage } from '../deploy/read-fleet-image';
import { readIPList } from '../deploy/read-ip-list';
import { readProviderAppState } from '../deploy/read-provider-app-state';
import { readSimVersionRows } from '../deploy/read-sim-version-rows';
import { runPreflight } from '../deploy/run-preflight';
import { runProbes } from '../deploy/run-probes';
import { runSweepReplay } from '../deploy/run-sweep-replay';
import { runVerify } from '../deploy/run-verify';
import type { AppState, DeployManifest, DeployTarget } from '../deploy/types';
import { waitForDeployedSHA } from '../deploy/wait-for-deployed-sha';
import { FlyctlError } from '../utils/flyctl-error';
import { requireEnvVar } from '../utils/require-env-var';
import { runCommandLine } from '../utils/run-command-line';
import { withDeadline } from '../utils/with-deadline';

// with --output, a command writes its value to the step's outputs itself, so a step that runs it
// fails when it fails: `echo "name=$(command)"` writes an empty value and passes
const OUTPUT_ARGS = {
  output: {
    description: 'append the value to GITHUB_OUTPUT under this name, in place of printing it',
    metavar: 'name',
    type: 'string',
  },
} as const satisfies Args;

const cutoverCommand = define({
  name: 'cutover',
  description: 'cut a stale app over to the image that the manifest job pinned in IMAGE_REFS',
  args: DEPLOY_APP_ARGS,
  run: async (ctx) => {
    await runCutover(ctx.values.app);
  },
});

const imagesCommand = define({
  name: 'images',
  description:
    "print each buildable app's image ref for HEAD, pinned by digest, and the apps this run ships, as JSON",
  args: OUTPUT_ARGS,
  run: async (ctx) => {
    await runImages(ctx.values.output);
  },
});

const imageEnvCommand = define({
  name: 'image-env',
  description:
    'print one IMAGE_<APP>=<ref> line per app, for GITHUB_ENV, from the refs in IMAGE_REFS',
  run: () => {
    runImageEnv();
  },
});

const verifyCommand = define({
  name: 'verify',
  description:
    'assert the apps this run deployed are online and current, from IMAGE_REFS; with no IMAGE_REFS, assert every app; any finding fails the run',
  run: async () => {
    await runVerify(readStaleApps());
  },
});

const preflightCommand = define({
  name: 'preflight',
  description:
    "assert every app's required env keys are covered by its fly env, secrets, or baked build args, and that the active engine covers the current content",
  run: async () => {
    await runPreflight();
  },
});

const listCommand = define({
  name: 'list',
  description: 'print the manifest app names as JSON',
  run: async () => {
    const manifest = await loadDeployManifest();

    console.log(JSON.stringify(manifest.apps.map((target) => target.app)));
  },
});

const engineHashCommand = define({
  name: 'engine-hash',
  description: 'print the canonical sim engine bundle hash',
  args: OUTPUT_ARGS,
  run: async (ctx) => {
    const hash = await loadEngineHash();

    await writeValue(hash, ctx.values.output);
  },
});

const sweepReplayCommand = define({
  name: 'sweep-replay',
  description:
    'tombstone expired sim versions, destroy their provider apps, and unpark newly-registered activities',
  run: async () => {
    await runSweepReplay();
  },
});

async function runCutover(app: string): Promise<void> {
  const staleness = await checkTargetStaleness(app);

  if (staleness.staleReason === null) {
    await runReconcilesForCurrentTarget(staleness);

    return;
  }

  // the manifest job pins an image for every app, so the run ships only the apps its plan named:
  // an app that it saw as current may have changed since, as when an older rerun finds a newer
  // release rolled back, and that is not this run's to deploy
  if (!(readStaleApps() ?? [app]).includes(app)) {
    console.log(`${app} was current when this run planned its release — skipping`);

    return;
  }

  const target = staleness.target;

  console.log(`deploying ${target.app} at ${staleness.sha} — ${staleness.staleReason}`);

  // the manifest job pinned the image this run pushed, and the full-stack gate booted that same
  // ref, so a push of the same tag after the gate cannot change what ships
  const image = target.dockerfile === undefined ? null : readImageRef(target.app);

  await withReleaseDB(async (db) => {
    await runRollout(db, target, staleness.sha, image);
  });
}

async function runImages(output: string | undefined): Promise<void> {
  const manifest = await loadDeployManifest();
  const sha = await readHeadSHA();

  const images: Record<string, string> = {};
  const stale: Array<string> = [];

  for (const target of manifest.apps) {
    const state = await readAppState(target.app);

    const changes = state.deployedSHA === null ? null : await readChangesSince(state.deployedSHA);

    if (findStaleReason(target, changes) !== null) {
      stale.push(target.app);
    }

    if (target.dockerfile !== undefined) {
      images[target.app] = await pinImageRef(buildImageRef(target.app, sha));
    }
  }

  await writeValue(JSON.stringify({ images, stale } satisfies ImageRefs), output);
}

async function writeValue(value: string, output: string | undefined): Promise<void> {
  if (output === undefined) {
    console.log(value);

    return;
  }

  await appendFile(
    requireEnvVar('GITHUB_OUTPUT', 'the value goes in the step outputs'),
    `${output}=${value}\n`,
  );
}

function runImageEnv(): void {
  process.stdout.write(formatImageEnv(readImageRefs().images));
}

function readImageRefs(): ImageRefs {
  const text = requireEnvVar('IMAGE_REFS', 'the manifest job resolved the refs once, as JSON');

  return imageRefsSchema.parse(JSON.parse(text));
}

// the apps this run ships, or null when no IMAGE_REFS says so, as in a manual run
function readStaleApps(): ReadonlyArray<string> | null {
  return process.env['IMAGE_REFS'] === undefined ? null : readImageRefs().stale;
}

function readImageRef(app: string): string {
  const ref = readImageRefs().images[app];

  invariant(ref !== undefined, `the manifest job pinned no image for ${app}`);

  return ref;
}

interface TargetStaleness {
  readonly sha: string;
  readonly staleReason: string | null;
  readonly state: Awaited<ReturnType<typeof readAppState>>;
  readonly target: DeployTarget;
}

async function checkTargetStaleness(app: string): Promise<TargetStaleness> {
  const manifest = await loadDeployManifest();

  const target = requireTarget(manifest, app);

  const sha = await readHeadSHA();
  const state = await readAppState(target.app);

  const changes = state.deployedSHA === null ? null : await readChangesSince(state.deployedSHA);
  const staleReason = findStaleReason(target, changes);

  return { sha, staleReason, state, target };
}

async function runReconcilesForCurrentTarget(staleness: TargetStaleness): Promise<void> {
  console.log(
    `${staleness.target.app} is current at ${staleness.state.deployedSHA ?? 'unknown'} — skipping`,
  );

  await runScheduledMachineReconcile(staleness.target);

  const deployedSHA = staleness.state.deployedSHA;

  // a rerun of an older release holds an older engine than the fleet runs, and registering it would
  // start the retention days of the engine in service
  if (deployedSHA !== null && (await readCommitRelation(deployedSHA)) === 'descendant') {
    console.log(`${staleness.target.app} runs a newer commit — leaving the sim-version registry`);

    return;
  }

  await runSimVersionReconcile(staleness.target);
}

async function withReleaseDB(run: (db: Kysely<DB>) => Promise<void>): Promise<void> {
  const databaseURL = requireEnvVar(
    'DATABASE_URL',
    'the release record backing rollback lives in the shared database',
  );

  const db = createDB({ databaseURL });

  try {
    await run(db);
  } finally {
    await db.destroy();
  }
}

const MS_PER_MINUTE = 60_000;

// A cutover that flyctl began but failed to finish leaves a green group on an unrecorded SHA beside
// the recorded release's blue machines, which the sweep refuses to touch
async function finishUnrecordedCutover(
  app: string,
  previous: ReleaseRow | undefined,
): Promise<AppState> {
  const fleet = await readAppState(app);

  if (previous === undefined) {
    return fleet;
  }

  const greenSHA = findUnrecordedGreenSHA(fleet.machines, previous.gitSha);

  if (greenSHA === null) {
    return fleet;
  }

  const [toRecorded, toHead] = await Promise.all([
    readCommitRelation(greenSHA, { head: previous.gitSha }),
    readCommitRelation(greenSHA),
  ]);

  const plan = planUnrecordedCutoverFinish(fleet.machines, greenSHA, { toHead, toRecorded });

  if (plan.kind !== 'finish') {
    return fleet;
  }

  console.warn(`${app} — finishing an earlier cutover to ${greenSHA} that flyctl left half done`);

  await applyCutoverFinish(app, plan);

  return readAppState(app);
}

// flyctl fails a bluegreen deploy when a Machines API error interrupts it after the green machines
// pass their checks; the release is up, so finish the cutover rather than fail the leg
async function applyDeployFinishingCutover(
  target: DeployTarget,
  sha: string,
  image: string | null,
): Promise<void> {
  const deployResult = await toSettledResult(applyDeploy(target, sha, image));

  if (deployResult.status === 'fulfilled') {
    return;
  }

  if (!(deployResult.reason instanceof FlyctlError)) {
    throw deployResult.reason;
  }

  const fleet = await readAppState(target.app);

  const plan = planCutoverFinish(fleet.machines, sha);

  if (plan.kind === 'none') {
    throw deployResult.reason;
  }

  console.warn(`${target.app} — flyctl failed after the green machines passed their checks`);

  if (plan.kind === 'finish') {
    await applyCutoverFinish(target.app, plan);
  }
}

async function runRollout(
  db: Kysely<DB>,
  target: DeployTarget,
  sha: string,
  image: string | null,
): Promise<void> {
  const previous = await readLatestRelease(db, target.app);
  const fleet = await finishUnrecordedCutover(target.app, previous);

  const recordedRelease = previous === undefined ? null : { gitSHA: previous.gitSha };
  const sweepPlan = planMachineSweep(fleet.machines, recordedRelease);

  // A sweep the planner can't resolve unambiguously fails the leg before flyctl ever runs, rather
  // than let its own "found multiple image versions" preflight fail it with no path to recovery but
  // a manual machine destroy.
  if (sweepPlan.kind === 'ambiguous') {
    console.error(`✗ ${target.app} — ${sweepPlan.reason}`);
    console.error(formatMachineTable(fleet.machines));

    process.exitCode = 1;

    return;
  }

  if (sweepPlan.kind === 'sweep') {
    await applyMachineSweepActions(target.app, sweepPlan.machines);
  }

  await runIPPostureReconcile(target);
  await applyDeployFinishingCutover(target, sha, image);
  await waitForDeployedSHA(target.app, sha);
  await runScheduledMachineReconcile(target);
  await runSimVersionReconcile(target);

  const findings = await runProbes(target.probes ?? []);

  if (findings.length === 0) {
    await withDeadline(() => recordRolloutRelease(db, target, sha, image), {
      afterMs: DEPLOY_BOUNDS.releaseRecordMinutes * MS_PER_MINUTE,
      label: `${target.app} release record`,
    });

    return;
  }

  for (const finding of findings) {
    console.error(`✗ ${target.app} — ${finding}`);
  }

  process.exitCode = 1;

  if (previous === undefined) {
    console.error(
      `✗ ${target.app} — no recorded release to roll back to; the broken release is still serving`,
    );

    return;
  }

  await runRollback(target, previous);
}

async function recordRolloutRelease(
  db: Kysely<DB>,
  target: DeployTarget,
  sha: string,
  image: string | null,
): Promise<void> {
  const fleetImage = await readFleetImage(target.app);

  const ref = image ?? (fleetImage === null ? null : formatFleetImageRef(fleetImage));

  if (ref === null) {
    console.log(`${target.app} has no single fleet image — skipping the release record`);

    return;
  }

  await recordRelease(db, {
    app: target.app,
    gitSHA: sha,
    image: ref,
    imageDigest: fleetImage?.digest ?? null,
  });
}

async function runRollback(target: DeployTarget, previous: ReleaseRow): Promise<void> {
  console.error(`rolling ${target.app} back to ${previous.image} (${previous.gitSha})`);

  await applyDeploy(target, previous.gitSha, previous.image);
  await waitForDeployedSHA(target.app, previous.gitSha);
  await runScheduledMachineReconcile(target);

  const findings = await runProbes(target.probes ?? []);

  if (findings.length === 0) {
    console.error(
      `✓ ${target.app} rolled back to ${previous.gitSha}; fix forward on the next push`,
    );

    return;
  }

  for (const finding of findings) {
    console.error(`✗ ${target.app} after rollback — ${finding}`);
  }

  console.error(
    `✗ ${target.app} — probes fail on the previous release too; the failure predates this deploy`,
  );
}

async function runIPPostureReconcile(target: DeployTarget): Promise<void> {
  const ips = await readIPList(target.app);

  const plan = planIPPosture({ app: target.app, exposure: target.exposure, ips });

  await applyIPPostureActions(plan.actions);
}

async function runScheduledMachineReconcile(target: DeployTarget): Promise<void> {
  const declarations = target.scheduledMachines ?? [];

  if (declarations.length === 0) {
    return;
  }

  const state = await readAppState(target.app);

  if (state.serviceImage === null || state.deployedSHA === null) {
    console.log(`${target.app} has no single service image — skipping scheduled machines`);

    return;
  }

  const actions = planScheduledMachineActions(
    declarations,
    state.serviceImage,
    state.scheduledMachines,
  );

  await applyScheduledMachineActions(target.app, state.deployedSHA, actions);
}

async function runSimVersionReconcile(target: DeployTarget): Promise<void> {
  if (target.simVersionProvider === undefined) {
    return;
  }

  const fleetImage = await readFleetImage(target.app);
  const engineHash = await loadEngineHashOnce();

  const providerApp = buildProviderAppName(engineHash);

  const [registryRows, providerAppState] = await Promise.all([
    readSimVersionRows(engineHash),
    readProviderAppState(providerApp),
  ]);

  const actions = planSimVersionActions({
    bunVersion: PINNED_BUN_VERSION,
    currentEngineHash: registryRows.current?.engineHash,
    engineHash,
    fleetImage,
    maxContentVersion: BUNDLED_CONTENT_VERSION,
    providerAppExists: providerAppState.exists,
    providerMachineExists: providerAppState.hasMachine,
    providerMachineID: providerAppState.machineID,
    providerMachineImageDigest: providerAppState.machineImageDigest,
    providerMachineRegion: providerAppState.machineRegion,
    region: target.simVersionProvider.region,
    registryRow: registryRows.registered,
    retentionDays: target.simVersionProvider.retentionDays,
  });

  await applySimVersionActions(actions);
}

let engineHashPromise: Promise<string> | null = null;

function loadEngineHashOnce(): Promise<string> {
  engineHashPromise ??= loadEngineHash();

  return engineHashPromise;
}

function requireTarget(manifest: DeployManifest, app: string): DeployTarget {
  const target = manifest.apps.find((candidate) => candidate.app === app);

  if (target === undefined) {
    const known = manifest.apps.map((candidate) => candidate.app).join(', ');

    throw new Error(`unknown app "${app}" — the manifest declares: ${known}`);
  }

  return target;
}

async function readHeadSHA(): Promise<string> {
  const sha = await $`git rev-parse HEAD`.text();

  return sha.trim();
}

const entry = define({
  name: 'deploy',
  description: 'Deploy and verify the Fly fleet against the repo-root deploy manifest',
});

const ran = await runCommandLine(process.argv.slice(2), entry, {
  output: console,
  subCommands: {
    cutover: cutoverCommand,
    'engine-hash': engineHashCommand,
    'image-env': imageEnvCommand,
    images: imagesCommand,
    list: listCommand,
    preflight: preflightCommand,
    'sweep-replay': sweepReplayCommand,
    verify: verifyCommand,
  },
});

if (!ran) {
  process.exitCode = 1;
}

// a library's leftover child process or socket keeps Bun alive after the command ends, and on CI
// that holds the deploy job open until its timeout cancels it
process.exit();
