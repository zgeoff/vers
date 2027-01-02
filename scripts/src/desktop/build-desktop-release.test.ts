import { expect, test } from 'bun:test';
import { buildDesktopRelease } from './build-desktop-release';

test('it names each system’s file with its hash, as the app reads a release', () => {
  const release = buildDesktopRelease(12, {
    linux: new TextEncoder().encode('linux'),
    windows: new TextEncoder().encode('windows'),
  });

  expect(release).toStrictEqual({
    build: 12,
    files: {
      linux: {
        name: 'vers-linux.tar.gz',
        sha256: 'caf90169eefa5f807d577486b9f795ab86ae2983c5c20806cff959117e90af18',
      },
      windows: {
        name: 'vers-windows.zip',
        sha256: '340d600392818df2413382dc7d8325c360d83ea49a262d31760348484bbc10b5',
      },
    },
  });
});
