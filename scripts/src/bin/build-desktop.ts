import { join } from 'node:path';
import { $ } from 'bun';
import { writeDesktopPage } from '../desktop/write-desktop-page';
import { writeDesktopProgram } from '../desktop/write-desktop-program';

// Builds the desktop app: its program, its page and the window that holds them. Tauri finds the
// program by the name of the system that it runs on.
const root = join(import.meta.dir, '../../../apps/desktop');

const hostTuple = await $`rustc --print host-tuple`.text();

const system = hostTuple.trim();
const extension = system.includes('windows') ? '.exe' : '';

await $`bun run codegen:images`;
await $`bun run codegen:styles --filter=@vers/desktop`;

await writeDesktopProgram({
  outfile: join(root, `src-tauri/binaries/vers-program-${system}${extension}`),
});

await writeDesktopPage(join(root, 'dist'));

await $`cargo build --release --locked --features tauri/custom-protocol`.cwd(
  join(root, 'src-tauri'),
);
