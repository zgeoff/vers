// A signal to 0 or below reaches a whole process group, and 1 is the system's first process.
export function parsePID(text: string): number | null {
  const pid = /^[1-9]\d*\n$/u.test(text) ? Number(text) : 0;

  return Number.isSafeInteger(pid) && pid > 1 ? pid : null;
}
