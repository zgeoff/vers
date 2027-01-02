import type { z } from 'zod';
import type { desktopReleaseSchema } from './desktop-release-schema';

type DesktopRelease = z.infer<typeof desktopReleaseSchema>;

// Names the packed app of each system, with the hash that a download of it must have.
export function buildDesktopRelease(
  build: number,
  files: Readonly<Record<keyof DesktopRelease['files'], Uint8Array>>,
): DesktopRelease {
  return {
    build,
    files: {
      linux: { name: 'vers-linux.tar.gz', sha256: hashFile(files.linux) },
      windows: { name: 'vers-windows.zip', sha256: hashFile(files.windows) },
    },
  };
}

function hashFile(bytes: Uint8Array): string {
  return new Bun.CryptoHasher('sha256').update(bytes).digest('hex');
}
