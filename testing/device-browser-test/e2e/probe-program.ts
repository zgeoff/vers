import { readlinkSync, realpathSync } from 'node:fs';

const NOT_OURS = new Set<unknown>(['EACCES', 'ENOENT']);

// Linux drops this link once a process ends, even before its parent collects it. It refuses the read
// when the process goes away during it, or when the PID now belongs to another user.
export function probeProgram(pid: number, executablePath: string): boolean {
  try {
    return readlinkSync(`/proc/${pid}/exe`) === realpathSync(executablePath);
  } catch (error) {
    if (error instanceof Error && 'code' in error && NOT_OURS.has(error.code)) {
      return false;
    }

    throw error;
  }
}
