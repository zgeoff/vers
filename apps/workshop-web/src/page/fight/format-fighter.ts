// The engine numbers fighters from 0, as in group-0-enemy-2. Several groups can fight at once, so
// that enemy is 1.3 on the page.
export function formatFighter(id: string): string {
  const enemy = /^group-(?<group>\d+)-enemy-(?<place>\d+)$/u.exec(id)?.groups;

  if (enemy) {
    return `Enemy ${Number(enemy['group']) + 1}.${Number(enemy['place']) + 1}`;
  }

  return id === 'avatar-0' ? 'Avatar' : id;
}
