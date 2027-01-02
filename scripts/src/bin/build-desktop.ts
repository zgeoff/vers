import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { $ } from 'bun';
import { packDesktop } from '../desktop/pack-desktop';
import { writeDesktopPage } from '../desktop/write-desktop-page';
import { writeDesktopProgram } from '../desktop/write-desktop-program';

// Builds the desktop app: its program, its page and the window that holds them. Tauri finds the
// program by the name of the system that it runs on. With the number of a build, it packs the app for
// a release too.
const root = join(import.meta.dir, '../../../apps/desktop');
const [build] = process.argv.slice(2);

const hostTuple = await $`rustc --print host-tuple`.text();

const system = hostTuple.trim();
const extension = system.includes('windows') ? '.exe' : '';
const program = join(root, `src-tauri/binaries/vers-program-${system}${extension}`);

await $`bun run codegen:images`;
await $`bun run codegen:styles --filter=@vers/desktop`;
await writeDesktopProgram({ outfile: program });
await writeDesktopPage(join(root, 'dist'));

await $`cargo build --release --locked --features tauri/custom-protocol`.cwd(
  join(root, 'src-tauri'),
);

if (build !== undefined) {
  const folder = join(root, 'src-tauri/target/packed');

  await mkdir(folder, { recursive: true });

  await packDesktop({
    window: join(root, `src-tauri/target/release/vers-desktop${extension}`),
    program,
    build: Number(build),
    folder,
  });
}
