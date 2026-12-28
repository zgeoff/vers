import { $ } from 'bun';

await $`bun run --cwd libs/design/styled-system codegen`;
await $`bun run --cwd libs/design/design-system codegen`;
await $`bun run --cwd apps/web codegen`;
await $`bun ${import.meta.dir}/write-game-image.ts`;
await $`bun run --cwd apps/web e2e:activity --project desktop --grep 'reply: connected$'`;
