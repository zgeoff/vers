// a defeat can cost more than the kills gave
export function formatXP(xp: number): string {
  return xp < 0 ? `${xp} XP` : `+${xp} XP`;
}
