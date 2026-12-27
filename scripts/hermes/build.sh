#!/bin/bash
set -euo pipefail

export DEBIAN_FRONTEND=noninteractive LC_ALL=C TZ=UTC SOURCE_DATE_EPOCH=0
trap 'cat /sys/fs/cgroup/memory.peak /sys/fs/cgroup/memory.events || echo "Memory counters unavailable" >&2' EXIT
snapshot=https://snapshot.ubuntu.com/ubuntu/20261223T000000Z
list=${TMPDIR:-/tmp}/hermes.list
printf 'deb %s %s main universe\n' "$snapshot" noble "$snapshot" noble-updates "$snapshot" noble-security > "$list"
apt=(apt-get -o "Dir::Etc::sourcelist=$list" -o Dir::Etc::sourceparts=- -o Acquire::Retries=2)
"${apt[@]}" update --error-on=any
"${apt[@]}" install -y --no-install-recommends clang-17 cmake ninja-build libicu-dev python3 zlib1g-dev xz-utils

mkdir /source /build /stage /stage/bin
tar xzf /source.tar.gz -C /source --strip-components=1
CC=clang-17 CXX=clang++-17 cmake -S /source -B /build -G Ninja \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS_RELEASE="-O2 -DNDEBUG" \
  -DCMAKE_CXX_FLAGS_RELEASE="-O2 -DNDEBUG" -DCMAKE_UNITY_BUILD=OFF \
  -DHERMES_RELEASE_VERSION=260318099.0.9 -DHERMES_ENABLE_TEST_SUITE=OFF \
  -DHERMES_ENABLE_INTL=ON -DHERMES_USE_STATIC_ICU=ON
time cmake --build /build --target hermes --parallel 1
strip -o /stage/bin/hermes /build/bin/hermes
chmod 755 /stage/bin/hermes
bash /recipe/package.sh
