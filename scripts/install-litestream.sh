#!/usr/bin/env bash
# Puts the Litestream that the service images ship at tmp/bin/litestream, for
# the tests that run it. services/Dockerfile holds the one pin.
set -euo pipefail

cd "$(dirname "$0")/.."

image="$(sed -nE 's/^COPY --from=(litestream\/litestream:[^ ]+).*/\1/p' services/Dockerfile)"
container="$(docker create "$image")"
trap 'docker rm "$container" > /dev/null' EXIT

mkdir -p tmp/bin
docker cp "$container:/usr/local/bin/litestream" tmp/bin/litestream
