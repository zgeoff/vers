import { BUNDLED_CONTENT_VERSION } from '@vers/content-version';
import { findStaleReason } from '../deploy/find-stale-reason';
import { loadDeployManifest } from '../deploy/load-deploy-manifest';
import { PINNED_BUN_VERSION, loadEngineHash } from '../deploy/load-engine-hash';
import { readAppState } from '../deploy/read-app-state';
import { readChangesSince } from '../deploy/read-changes-since';
import { readCommitRelation } from '../deploy/read-commit-relation';
import { readFleetImage } from '../deploy/read-fleet-image';
import type { DeployTarget } from '../deploy/types';
import { applySimVersionActions } from './apply-sim-version-actions';
import { buildProviderAppName } from './build-provider-app-name';
import { findRegistrationFault } from './find-registration-fault';
import { planSimVersionActions } from './plan-sim-version-actions';
import { readProviderAppState } from './read-provider-app-state';
import { readSimVersionRows } from './read-sim-version-rows';

export async function runEngineRegistration(): Promise<void> {
  const manifest = await loadDeployManifest();

  for (const target of manifest.apps) {
    if (target.simVersionProvider !== undefined) {
      await runAppRegistration(target, target.simVersionProvider);
    }
  }
}

type SimVersionProvider = NonNullable<DeployTarget['simVersionProvider']>;

async function runAppRegistration(
  target: DeployTarget,
  provider: SimVersionProvider,
): Promise<void> {
  const state = await readAppState(target.app);

  // a rerun of an older release holds an older engine than the fleet runs, and registering it would
  // start the retention days of the engine in service
  if (
    state.deployedSHA !== null &&
    (await readCommitRelation(state.deployedSHA)) === 'descendant'
  ) {
    console.log(`${target.app} runs a newer commit — leaving the sim-version registry`);

    return;
  }

  const changes = state.deployedSHA === null ? null : await readChangesSince(state.deployedSHA);

  const fleetImage = await readFleetImage(target.app);

  const fault = findRegistrationFault({
    fleetImage,
    staleReason: findStaleReason(target, changes),
  });

  if (fault !== null) {
    console.error(`✗ ${target.app} — ${fault}`);

    process.exitCode = 1;

    return;
  }

  const engineHash = await loadEngineHash();

  const [registryRows, providerAppState] = await Promise.all([
    readSimVersionRows(engineHash),
    readProviderAppState(buildProviderAppName(engineHash)),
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
    providerMachineState: providerAppState.machineState,
    region: provider.region,
    registryRow: registryRows.registered,
    retentionDays: provider.retentionDays,
  });

  await applySimVersionActions(actions);

  console.log(`${target.app} — engine ${engineHash} registered with ${actions.length} action(s)`);
}
