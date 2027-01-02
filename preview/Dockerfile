FROM oven/bun:1.5.0 AS build
WORKDIR /vers
COPY . .
RUN bun install --frozen-lockfile
RUN bun --bun run --cwd libs/styled-system codegen && \
    bun --bun run --cwd libs/design-system codegen && \
    bun --bun run --cwd apps/web codegen && \
    bun --bun run --cwd modules/local-game codegen && \
    bun testing/device-suite/src/bin/write-preview-page.ts
RUN bun scripts/src/bin/write-game-image.ts
USER bun
CMD ["bun", "--no-env-file", "testing/device-suite/src/bin/serve-preview.ts"]
