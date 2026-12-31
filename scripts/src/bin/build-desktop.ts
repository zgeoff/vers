import { join } from 'node:path';
import { $ } from 'bun';

// Builds the desktop app: its program, its page and the window that holds them. Tauri finds the
// program by the name of the system that it runs on.
const root = join(import.meta.dir, '../../../apps/desktop');

const system = await $`rustc --print host-tuple`.text();

await Bun.build({
  entrypoints: [join(root, 'src/main.ts')],
  compile: { outfile: join(root, `src-tauri/binaries/vers-program-${system.trim()}`) },
});

await Bun.build({
  entrypoints: [join(root, 'src/index.html')],
  outdir: join(root, 'dist'),
  target: 'browser',
});

await $`cargo build --release --locked --features tauri/custom-protocol`.cwd(
  join(root, 'src-tauri'),
);
