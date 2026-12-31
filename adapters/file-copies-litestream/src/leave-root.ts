import { chownSync } from 'node:fs';

const NOBODY = 65_534;

// Fly mounts a volume as root, so only root can hand its folder to the user that runs the service.
export function leaveRoot(folder: string): void {
  if (process.getuid?.() !== 0) {
    return;
  }

  chownSync(folder, NOBODY, NOBODY);
  process.setgroups?.([NOBODY]);
  process.setgid?.(NOBODY);
  process.setuid?.(NOBODY);
}
