import { checkTarget } from './check-target';
import { loadDeployManifest } from './load-deploy-manifest';
import { pickVerifyTargets } from './pick-verify-targets';
import { planIPPosture } from './plan-ip-posture';
import { readAppState } from './read-app-state';
import { readChangesSince } from './read-changes-since';
import { readFleetRelations } from './read-fleet-relations';
import { readIPList } from './read-ip-list';
import { runProbes } from './run-probes';

export async function runVerify(deployed: ReadonlyArray<string> | null): Promise<void> {
  const manifest = await loadDeployManifest();

  const targets = pickVerifyTargets(manifest.apps, deployed);

  if (targets.length === 0) {
    console.log('this run deployed no app — nothing to verify');

    return;
  }

  let failed = false;

  for (const target of targets) {
    const state = await readAppState(target.app);

    const changes = state.deployedSHA === null ? null : await readChangesSince(state.deployedSHA);

    const relations = await readFleetRelations(state);
    const ips = await readIPList(target.app);

    const ipPlan = planIPPosture({ app: target.app, exposure: target.exposure, ips });

    const findings = [
      ...checkTarget(target, state, changes, relations),
      ...(await runProbes(target.probes ?? [])),
      ...ipPlan.violations,
    ];

    if (findings.length === 0) {
      console.log(`✓ ${target.app} — online and current at ${state.deployedSHA ?? 'unknown'}`);
      continue;
    }

    failed = true;

    for (const finding of findings) {
      console.error(`✗ ${target.app} — ${finding}`);
    }
  }

  if (failed) {
    process.exitCode = 1;
  }
}
