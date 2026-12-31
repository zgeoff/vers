import invariant from 'tiny-invariant';
import { buildProviderAppName } from './build-provider-app-name';
import type { SimVersionAction, SimVersionActionInput } from './types';

export function planSimVersionActions(
  input: Readonly<SimVersionActionInput>,
): ReadonlyArray<SimVersionAction> {
  if (input.fleetImage === null) {
    return [];
  }

  const providerApp = buildProviderAppName(input.engineHash);
  const imageRef = `${input.fleetImage.repository}@${input.fleetImage.digest}`;

  const rowIsCurrent =
    input.currentEngineHash === input.engineHash &&
    input.registryRow?.imageRef === imageRef &&
    input.registryRow?.maxContentVersion === input.maxContentVersion;

  const machineIsCurrent =
    input.providerMachineImageDigest === input.fleetImage.digest &&
    input.providerMachineRegion === input.region &&
    input.providerMachineState === 'started';

  if (rowIsCurrent && input.providerAppExists && input.providerMachineExists && machineIsCurrent) {
    return [];
  }

  const actions: Array<SimVersionAction> = [];

  if (!input.providerAppExists) {
    actions.push(
      { app: providerApp, kind: 'create-provider-app' },
      { app: providerApp, kind: 'allocate-flycast-ip' },
    );
  }

  if (!input.providerAppExists || !input.providerMachineExists) {
    actions.push({
      app: providerApp,
      image: imageRef,
      kind: 'run-provider-machine',
      region: input.region,
    });
  } else if (!machineIsCurrent) {
    invariant(input.providerMachineID !== null, 'a provider machine that exists carries an id');

    actions.push({
      app: providerApp,
      image: imageRef,
      kind: 'replace-provider-machine',
      machineID: input.providerMachineID,
      region: input.region,
    });
  }

  actions.push({
    input: {
      bunVersion: input.bunVersion,
      engineHash: input.engineHash,
      imageRef,
      maxContentVersion: input.maxContentVersion,
      providerURL: `http://${providerApp}.flycast`,
      retentionDays: input.retentionDays,
    },
    kind: 'upsert-registry-row',
  });

  return actions;
}
