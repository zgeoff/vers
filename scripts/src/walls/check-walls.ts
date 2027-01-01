import type { Fault, Inventory, PublicNames } from './types';

export function checkWalls(data: Inventory): Array<Fault> {
  const faults: Array<Fault> = [];

  for (const feature of data.features) {
    if (feature.exports !== 1 || data.retired.includes(feature.name)) {
      faults.push({
        check: 1,
        message: `${feature.name} needs one export and a name that was never retired.`,
      });
    }

    for (const name of [...feature.figures, ...feature.stats]) {
      if (!name.startsWith(`${feature.name}/`)) {
        faults.push({ check: 1, message: `${name} must start with ${feature.name}/.` });
      }
    }
  }

  for (const change of collectNameChanges(data.listedNames, data.names)) {
    faults.push({
      check: 2,
      message: `${change}. Keep it inside the package, or list it with bun run walls --write.`,
    });
  }

  for (const input of data.inputs) {
    faults.push({ check: 3, message: `${input} takes state. Send choices and IDs only.` });
  }

  for (const table of data.tables) {
    faults.push({ check: 4, message: `Prefix ${table} with its owner.` });
  }

  for (const path of data.workshopNames) {
    faults.push({
      check: 9,
      message: `${path} names the workshop. Move what only the workshop needs into modules/workshop.`,
    });
  }

  return faults;
}

function collectNameChanges(listed: PublicNames, found: PublicNames): Array<string> {
  const changes: Array<string> = [];

  for (const path of new Set([...Object.keys(listed), ...Object.keys(found)])) {
    const was = listed[path] ?? [];
    const is = found[path] ?? [];

    for (const name of is.filter((entry) => !was.includes(entry))) {
      changes.push(`${path} exports ${name}, which walls.json doesn't list`);
    }

    for (const name of was.filter((entry) => !is.includes(entry))) {
      changes.push(`walls.json lists ${name}, which ${path} doesn't export`);
    }
  }

  return changes;
}
