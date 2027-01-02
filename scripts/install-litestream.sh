#!/usr/bin/env bash
# Puts the Litestream that the service images ship at tmp/bin/litestream, for
# the tests that run it. services/Dockerfile holds the one pin.
#
# Docker Hub sometimes answers a fetch with a 5xx, so when the image isn't
# local yet, the pull is tried 5 times, waiting LITESTREAM_PULL_WAIT seconds
# (default 5) after the first failure and twice as long after each later one.
# docker create then reads the local image and fetches nothing.
set -euo pipefail

cd "$(dirname "$0")/.."

attempts=5
wait_seconds="${LITESTREAM_PULL_WAIT:-5}"

if [[ ! "$wait_seconds" =~ ^[0-9]+$ ]]; then
  echo "install-litestream: LITESTREAM_PULL_WAIT must be a whole number of seconds, not '$wait_seconds'" >&2
  exit 2
fi
# 10# reads the value as decimal, so a leading zero is no octal prefix
wait_seconds=$((10#$wait_seconds))

image="$(sed -nE 's/^COPY --from=(litestream\/litestream:[^ ]+).*/\1/p' services/Dockerfile)"

if ! docker image inspect "$image" > /dev/null 2>&1; then
  attempt=1
  until docker pull --quiet "$image" > /dev/null; do
    if ((attempt >= attempts)); then
      echo "install-litestream: docker pull $image failed $attempts times" >&2
      exit 1
    fi
    echo "install-litestream: docker pull failed (attempt $attempt of $attempts), retrying in ${wait_seconds}s" >&2
    sleep "$wait_seconds"
    attempt=$((attempt + 1))
    wait_seconds=$((wait_seconds * 2))
  done
fi

container="$(docker create "$image")"
trap 'docker rm "$container" > /dev/null' EXIT

mkdir -p tmp/bin
docker cp "$container:/usr/local/bin/litestream" tmp/bin/litestream
