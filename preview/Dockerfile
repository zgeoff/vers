FROM oven/bun:1.5.0 AS build
WORKDIR /vers
COPY . .
RUN bun install --frozen-lockfile
RUN bun --bun run --cwd libs/design/styled-system codegen && \
    bun --bun run --cwd libs/design/design-system codegen && \
    bun --bun run --cwd apps/web codegen && \
    bun testing/rules-file/src/bin/build-fight-preview.ts

FROM oven/bun:1.5.0
WORKDIR /vers
COPY --from=build /vers/preview/dist ./preview/dist
COPY testing/rules-file/src/bin/serve-fight-preview.ts .
USER bun
CMD ["bun", "serve-fight-preview.ts"]
