import { BUNDLED_CONTENT_VERSION } from '@vers/content-version';
import { createDB } from '@vers/db';
import type { DB } from '@vers/db';
import { readLatestRelease, recordRelease } from '@vers/release-registry';
import type { ReleaseRow } from '@vers/release-registry';
import { $ } from 'bun';
import { define } from 'gunshi';
import type { Kysely } from 'kysely';
import invariant from 'tiny-invariant';
import { applyBuild } from '../deploy/apply-build';
import { applyDeploy } from '../deploy/apply-deploy';
import { applyImageBuilds } from '../deploy/apply-image-builds';
import { applyIPPostureActions } from '../deploy/apply-ip-posture-actions';
import { applyMachineSweepActions } from '../deploy/apply-machine-sweep-actions';
import { applyScheduledMachineActions } from '../deploy/apply-scheduled-machine-actions';
import { applySimVersionActions } from '../deploy/apply-sim-version-actions';
import { buildImageRef } from '../deploy/build-image-ref';
import { buildProviderAppName } from '../deploy/build-provider-app-name';
import { DEPLOY_APP_ARGS } from '../deploy/deploy-args';
import { DEPLOY_BOUNDS } from '../deploy/deploy-bounds';
import { findStaleReason } from '../deploy/find-stale-reason';
import { formatImageEnv } from '../deploy/format-image-env';
import { formatMachineTable } from '../deploy/format-machine-table';
import { imageRefsSchema } from '../deploy/image-refs';
import type { ImageRefs } from '../deploy/image-refs';
import { loadDeployManifest } from '../deploy/load-deploy-manifest';
import { PINNED_BUN_VERSION, loadEngineHash } from '../deploy/load-engine-hash';
import { pinImageRef } from '../deploy/pin-image-ref';
import { planIPPosture } from '../deploy/plan-ip-posture';
import { planMachineSweep } from '../deploy/plan-machine-sweep';
import { planScheduledMachineActions } from '../deploy/plan-scheduled-machine-actions';
import { planSimVersionActions } from '../deploy/plan-sim-version-actions';
import { readAppState } from '../deploy/read-app-state';
import { readChangesSince } from '../deploy/read-changes-since';
import { readFleetImage } from '../deploy/read-fleet-image';
import { readIPList } from '../deploy/read-ip-list';
import { readProviderAppState } from '../deploy/read-provider-app-state';
import { readSimVersionRow } from '../deploy/read-sim-version-row';
import { runPreflight } from '../deploy/run-preflight';
import { runProbes } from '../deploy/run-probes';
import { runSweepReplay } from '../deploy/run-sweep-replay';
import { runVerify } from '../deploy/run-verify';
import type { DeployManifest, DeployTarget } from '../deploy/types';
import { waitForDeployedSHA } from '../deploy/wait-for-deployed-sha';
import { requireEnvVar } from '../utils/require-env-var';
import { runCommandLine } from '../utils/run-command-line';
import { withDeadline } from '../utils/with-deadline';

const deployCommand = define({
  name: 'deploy',
  description: 'deploy an app when its fleet is stale relative to HEAD',
  args: DEPLOY_APP_ARGS,
  run: async (ctx) => {
    await runDeploy(ctx.values.app);
  },
});

const buildCommand = define({
  name: 'build',
  description: 'build and push an app image when its fleet is stale relative to HEAD',
  args: DEPLOY_APP_ARGS,
  run: async (ctx) => {
    await runBuild(ctx.values.app);
  },
});

const buildAllCommand = define({
  name: 'build-all',
  description:
    "build and push every app's image for HEAD, whatever its fleet runs, so a passed run stores them",
  args: {
    'no-push': {
      description: 'build only, and store nothing in the registry: a run that is not a push',
      type: 'boolean',
    },
  },
  run: async (ctx) => {
    await runBuildAll({ push: ctx.values['no-push'] !== true });
  },
});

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
    "print each buildable app's image ref for HEAD as JSON: the refs the full-stack gate boots, and the refs that cutover ships, pinned by digest",
  run: async () => {
    await runImages();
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
  description: 'assert every app is online and current; any finding fails the run',
  run: async () => {
    await runVerify();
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
  run: async () => {
    const hash = await loadEngineHash();

    console.log(hash);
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

async function runDeploy(app: string): Promise<void> {
  const staleness = await checkTargetStaleness(app);

  if (staleness.staleReason === null) {
    await runReconcilesForCurrentTarget(staleness);

    return;
  }

  const target = staleness.target;

  console.log(`deploying ${target.app} at ${staleness.sha} — ${staleness.staleReason}`);

  await setEngineHashEnv(target);

  const image = target.dockerfile === undefined ? null : await applyBuild(target, staleness.sha);

  await withReleaseDB(async (db) => {
    await runRollout(db, target, staleness.sha, image);
  });
}

async function runBuild(app: string): Promise<void> {
  const staleness = await checkTargetStaleness(app);

  const target = staleness.target;

  if (staleness.staleReason === null) {
    console.log(
      `${target.app} is current at ${staleness.state.deployedSHA ?? 'unknown'} — skipping`,
    );

    return;
  }

  if (target.dockerfile === undefined) {
    console.log(`${target.app} has no dockerfile — nothing to build`);

    return;
  }

  console.log(`building ${target.app} at ${staleness.sha} — ${staleness.staleReason}`);

  await setEngineHashEnv(target);

  const image = await applyBuild(target, staleness.sha);

  console.log(`pushed ${image}`);
}

// the remote builder runs every build, so a few at once cost this runner only their log output
const IMAGE_BUILD_CONCURRENCY = 4;

interface BuildAllOptions {
  readonly push: boolean;
}

async function runBuildAll(options: Readonly<BuildAllOptions>): Promise<void> {
  const manifest = await loadDeployManifest();
  const sha = await readHeadSHA();

  console.log(`building every app image at ${sha}`);

  const refs = await applyImageBuilds({
    run: async (target) => {
      await setEngineHashEnv(target);

      return applyBuild(target, sha, undefined, { push: options.push });
    },
    concurrency: IMAGE_BUILD_CONCURRENCY,
    targets: manifest.apps,
  });

  for (const ref of refs) {
    console.log(`${options.push ? 'pushed' : 'built'} ${ref}`);
  }
}

async function runCutover(app: string): Promise<void> {
  const staleness = await checkTargetStaleness(app);

  if (staleness.staleReason === null) {
    await runReconcilesForCurrentTarget(staleness);

    return;
  }

  const target = staleness.target;

  console.log(`deploying ${target.app} at ${staleness.sha} — ${staleness.staleReason}`);

  // the manifest job pinned the image this run stored, and the full-stack gate booted that same
  // ref, so a build of the same commit after the gate cannot change what ships
  const image = target.dockerfile === undefined ? null : readShipRef(target.app);

  await withReleaseDB(async (db) => {
    await runRollout(db, target, staleness.sha, image);
  });
}

async function runImages(): Promise<void> {
  const manifest = await loadDeployManifest();
  const sha = await readHeadSHA();

  const stack: Record<string, string> = {};
  const ship: Record<string, string> = {};

  await withReleaseDB(async (db) => {
    for (const target of manifest.apps) {
      if (target.dockerfile === undefined) {
        continue;
      }

      const state = await readAppState(target.app);

      const changes = state.deployedSHA === null ? null : await readChangesSince(state.deployedSHA);
      const staleReason = findStaleReason(target, changes);

      if (staleReason !== null) {
        const pinned = await pinImageRef(buildImageRef(target.app, sha).ref);

        stack[target.app] = pinned;
        ship[target.app] = pinned;
        continue;
      }

      const release = await readLatestRelease(db, target.app);

      if (release !== undefined) {
        stack[target.app] = release.image;
        continue;
      }

      const fleetImage = await readFleetImage(target.app);

      if (fleetImage === null) {
        throw new Error(
          `${target.app} has no built ref, recorded release, or single fleet image to resolve`,
        );
      }

      stack[target.app] = `${fleetImage.repository}:${fleetImage.tag}`;
    }
  });

  console.log(JSON.stringify({ ship, stack } satisfies ImageRefs));
}

function runImageEnv(): void {
  process.stdout.write(formatImageEnv(readImageRefs().stack));
}

function readImageRefs(): ImageRefs {
  const text = requireEnvVar('IMAGE_REFS', 'the manifest job resolved the refs once, as JSON');

  return imageRefsSchema.parse(JSON.parse(text));
}

function readShipRef(app: string): string {
  const ref = readImageRefs().ship[app];

  invariant(
    ref !== undefined,
    `${app} is stale, but the manifest job pinned no image for it: it read the app as current`,
  );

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

async function runRollout(
  db: Kysely<DB>,
  target: DeployTarget,
  sha: string,
  image: string | null,
): Promise<void> {
  const previous = await readLatestRelease(db, target.app);
  const fleet = await readAppState(target.app);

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
  await applyDeploy(target, sha, image);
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

  const ref = image ?? (fleetImage === null ? null : `${fleetImage.repository}:${fleetImage.tag}`);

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

const SIM_ENGINE_HASH_BUILD_ARG_NAMES = ['SIM_ENGINE_HASH', 'VITE_SIM_ENGINE_HASH'];

async function setEngineHashEnv(target: DeployTarget): Promise<void> {
  const buildArgs = target.buildArgsFromEnv ?? [];

  if (!SIM_ENGINE_HASH_BUILD_ARG_NAMES.some((name) => buildArgs.includes(name))) {
    return;
  }

  const hash = await loadEngineHashOnce();

  for (const name of SIM_ENGINE_HASH_BUILD_ARG_NAMES) {
    process.env[name] = hash;
  }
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

  const [registryRow, providerAppState] = await Promise.all([
    readSimVersionRow(engineHash),
    readProviderAppState(providerApp),
  ]);

  const actions = planSimVersionActions({
    bunVersion: PINNED_BUN_VERSION,
    engineHash,
    fleetImage,
    maxContentVersion: BUNDLED_CONTENT_VERSION,
    providerAppExists: providerAppState.exists,
    providerMachineExists: providerAppState.hasMachine,
    providerMachineID: providerAppState.machineID,
    providerMachineImageDigest: providerAppState.machineImageDigest,
    providerMachineRegion: providerAppState.machineRegion,
    region: target.simVersionProvider.region,
    registryRow,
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
    build: buildCommand,
    'build-all': buildAllCommand,
    cutover: cutoverCommand,
    deploy: deployCommand,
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
