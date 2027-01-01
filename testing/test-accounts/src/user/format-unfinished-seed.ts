export function formatUnfinishedSeed(email: string, reason: string): string {
  return `${reason}\n${email} exists, and may have no avatar; delete it with qa:reset --all before you seed it again`;
}
