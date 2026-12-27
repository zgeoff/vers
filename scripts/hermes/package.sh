#!/bin/bash
set -euo pipefail
cd source
cp LICENSE ../stage/LICENSE

# Some bundled libraries keep their terms in the first comment of a source file.
{
  for file in external/llvh/LICENSE.txt external/llvh/include/llvh/Support/LICENSE.TXT \
    include/hermes/Regex/LICENSE.TXT external/esprima/LICENSE.BSD \
    external/boost/boost_1_86_0/LICENSE_1_0.txt external/zip/UNLICENSE \
    doc/icu_license.txt ../usr/share/doc/libicu74/copyright ../out/icu-LICENSE ../out/python-LICENSE; do
    printf '\n=== %s ===\n' "${file#..}"
    cat "$file"
  done
  for file in external/dtoa/{dtoa,g_fmt}.c external/llvh/include/llvh/Support/{xxhash,MD5}.h \
    external/llvh/lib/Support/{regcomp.c,regex_impl.h,regstrlcpy.c} \
    external/boost/boost_1_86_0/libs/context/src/asm/*_x86_64_sysv_elf_gas.S; do
    printf '\n=== %s ===\n' "$file"
    sed -n '1,/\*\//p' "$file"
  done
  printf '\n=== LLVH ConvertUTF ===\n'
  head -n 29 external/llvh/lib/Support/ConvertUTF.cpp
  printf '\n=== ECMAScript Shims iterator helpers ===\n'
  head -n 24 lib/InternalJavaScript/05-IteratorHelperDependencies.js
  printf '\n=== Math.sumPrecise (Python math.fsum adapted to JavaScript) ===\n'
  head -n 41 lib/InternalJavaScript/20-MathPrototypeSumPrecise.js
  printf '\n=== Boost.Context ===\n'
  head -n 5 external/boost/boost_1_86_0/libs/context/src/posix/stack_traits.cpp
  printf '\n=== Dragonbox (Boost Software License 1.0) ===\n'
  head -n 16 external/dragonbox/dragonbox/dragonbox.h
  printf '\n=== fast_float (MIT) ===\n'
  head -n 50 external/fast_float/fast_float/fast_float.h
} > ../stage/THIRD_PARTY_NOTICES

cd ../stage
{
  cat ../recipe/inputs.json
  grep '^snapshot=' ../recipe/build.sh
  grep -E '^CMAKE_(BUILD_TYPE|UNITY_BUILD|(ASM|C|CXX)_(COMPILER|FLAGS_RELEASE)):' ../build/CMakeCache.txt
  grep -E '^HERMES_(RELEASE_VERSION|ENABLE_TEST_SUITE|ENABLE_INTL|USE_STATIC_ICU|ENABLE_DEBUGGER):' ../build/CMakeCache.txt
  sha256sum bin/hermes LICENSE THIRD_PARTY_NOTICES
  dpkg-query -W
} > BUILDINFO

archive=../out/hermes-v260318099.0.9-linux-x64.tar.xz
tar --format=gnu --mtime=@0 --owner=0 --group=0 --numeric-owner --mode='u=rwX,go=rX' \
  -cf - bin/hermes LICENSE THIRD_PARTY_NOTICES BUILDINFO | xz -6 --threads=1 > "$archive"
sha256sum "$archive" bin/hermes
