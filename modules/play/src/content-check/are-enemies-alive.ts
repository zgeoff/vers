import type { EncounterDefinition } from '@vers/fight';

// The engine lifts any enemy to one point of life, which hides a mistake in the numbers.
export function areEnemiesAlive(encounter: EncounterDefinition) {
  const enemies = encounter.kind === 'waves' ? encounter.waves.flat() : encounter.enemies;

  return enemies.every((enemy) => {
    const lifeMilli = enemy.lines.reduce(
      (sum, line) => (line.stat === 'fight/life' ? sum + line.amount : sum),
      0,
    );

    return lifeMilli >= 1000;
  });
}
