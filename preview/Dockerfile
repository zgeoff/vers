FROM oven/bun:1.5.0 AS build
WORKDIR /vers
COPY . .
RUN bun install --frozen-lockfile
RUN bun --bun run --cwd libs/design/styled-system codegen && \
    bun --bun run --cwd libs/design/design-system codegen && \
    bun --bun run --cwd apps/web codegen && \
    bun testing/rules-file/src/bin/build-fight-preview.ts
RUN bun scripts/src/bin/write-game-image.ts
USER bun
CMD ["bun", "--no-env-file", "testing/foundation/src/bin/activity-entry.ts"]
