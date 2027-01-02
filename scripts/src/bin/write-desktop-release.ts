import { join } from 'node:path';
import { buildDesktopRelease } from '../desktop/build-desktop-release';

// Writes `desktop.json` beside the packed apps of one build, which the apps before it read. It
// imports no package, so the release job installs none.
const [folder, build] = process.argv.slice(2);

if (folder === undefined || build === undefined) {
  throw new Error('Pass the folder of the packed apps, then the number of the build');
}

const release = buildDesktopRelease(Number(build), {
  linux: await Bun.file(join(folder, 'vers-linux.tar.gz')).bytes(),
  windows: await Bun.file(join(folder, 'vers-windows.zip')).bytes(),
});

await Bun.write(join(folder, 'desktop.json'), JSON.stringify(release));
