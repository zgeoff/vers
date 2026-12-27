import type { Fault, Inventory } from './types';

export function checkWalls(data: Inventory): Array<Fault> {
  const faults: Array<Fault> = [];

  const names = new Set(data.features.map((feature) => feature.name));

  const calls = new Set(
    data.features.filter((feature) => feature.area !== 'simulation').map((feature) => feature.name),
  );

  for (const [path, expected] of Object.entries(data.expected)) {
    if (data.actual[path] !== expected) {
      faults.push({ check: 1, message: `${path} is stale. Run bun run walls --write.` });
    }
  }

  for (const feature of data.features) {
    if (feature.exports !== 1 || data.retired.includes(feature.name)) {
      faults.push({
        check: 2,
        message: `${feature.name} needs one export and a name that was never retired.`,
      });
    }

    const halves = feature.name.split('-and-');

    if (halves.length > 1 && (halves.length !== 2 || halves.some((name) => !names.has(name)))) {
      faults.push({ check: 4, message: `${feature.name} needs both features.` });
    }

    for (const name of [...feature.figures, ...feature.stats]) {
      if (!name.startsWith(`${feature.name}/`)) {
        faults.push({ check: 6, message: `${name} must start with ${feature.name}/.` });
      }
    }
  }

  for (const key of new Set([...Object.keys(data.types), ...Object.keys(data.recorded)])) {
    if (data.types[key] !== data.recorded[key]) {
      faults.push({
        check: 3,
        message: `${key} changed. Review the core and run bun run walls --write.`,
      });
    }
  }

  for (const name of data.dependencies) {
    if (!data.outside.includes(name)) {
      faults.push({ check: 5, message: `${name} is outside the approved packages. Use a port.` });
    }
  }

  for (const name of data.missing) {
    faults.push({ check: 5, message: `Declare ${name} in package.json.` });
  }

  for (const table of data.tables) {
    faults.push({ check: 6, message: `Prefix ${table} with its owner.` });
  }

  for (const input of data.inputs) {
    faults.push({ check: 7, message: `${input} takes state. Send choices and IDs only.` });
  }

  for (const name of new Set([...data.screens, ...calls])) {
    if (!data.screens.includes(name) || (!calls.has(name) && !data.groups.includes(name))) {
      faults.push({ check: 8, message: `${name} needs matching screens and calls.` });
    }
  }

  if (
    data.adapters.length !== 5 ||
    ['keys', 'signer', 'sqlite', 'link', 'replay'].some(
      (part) => !data.adapters.some((name) => name.startsWith(`${part}-`)),
    ) ||
    data.offline.toSorted().join(',') !== data.adapters.toSorted().join(',')
  ) {
    faults.push({ check: 13, message: 'Use exactly the five listed offline adapters.' });
  }

  return faults;
}
