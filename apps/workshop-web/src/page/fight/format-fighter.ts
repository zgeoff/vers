// The engine numbers fighters from 0, as in group-0-enemy-2.
export function formatFighter(id: string): string {
  const enemy = /^group-\d+-enemy-(?<place>\d+)$/u.exec(id)?.groups?.['place'];

  if (enemy !== undefined) {
    return `Enemy ${Number(enemy) + 1}`;
  }

  return id === 'avatar-0' ? 'Avatar' : id;
}
