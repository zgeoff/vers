export function formatNameConflict(label: 'avatar name' | 'username', value: string): string {
  return `another account holds the ${label} ${value}; pick another --user`;
}
