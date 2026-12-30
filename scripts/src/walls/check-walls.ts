import type { Fault, Inventory } from './types';

// Nothing calls this while folders move. Call it from `runWalls` again, with the faults from
// `readTableFaults` and `readCallFaults`, once the folders it reads are in place.
export function checkWalls(data: Inventory): Array<Fault> {
  const faults: Array<Fault> = [];

  for (const feature of data.features) {
    if (feature.exports !== 1 || data.retired.includes(feature.name)) {
      faults.push({
        check: 2,
        message: `${feature.name} needs one export and a name that was never retired.`,
      });
    }

    for (const name of [...feature.figures, ...feature.stats]) {
      if (!name.startsWith(`${feature.name}/`)) {
        faults.push({ check: 6, message: `${name} must start with ${feature.name}/.` });
      }
    }
  }

  for (const table of data.tables) {
    faults.push({ check: 6, message: `Prefix ${table} with its owner.` });
  }

  for (const input of data.inputs) {
    faults.push({ check: 7, message: `${input} takes state. Send choices and IDs only.` });
  }

  return faults;
}
