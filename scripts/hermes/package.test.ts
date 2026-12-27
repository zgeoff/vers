import { expect, test } from 'bun:test';
import { join } from 'node:path';
import { createStubBin, runBashScript } from '@zgeoff/testing/bin';
import { createTempDir } from '@zgeoff/testing/fs';
import { $ } from 'bun';

async function setupTest() {
  const tempDirectory = createTempDir('hermes-package-').path;
  const stubDirectory = join(tempDirectory, 'bin');

  createStubBin(stubDirectory, 'dpkg-query', { answers: [{ args: ['-W'], stdout: 'clang-17\n' }] });

  for (const file of [
    'source/LICENSE',
    'source/external/llvh/LICENSE.txt',
    'source/external/llvh/include/llvh/Support/LICENSE.TXT',
    'source/include/hermes/Regex/LICENSE.TXT',
    'source/external/esprima/LICENSE.BSD',
    'source/external/boost/boost_1_86_0/LICENSE_1_0.txt',
    'source/external/boost/boost_1_86_0/libs/context/src/asm/jump_x86_64_sysv_elf_gas.S',
    'source/external/boost/boost_1_86_0/libs/context/src/posix/stack_traits.cpp',
    'source/external/zip/UNLICENSE',
    'source/doc/icu_license.txt',
    'source/external/dtoa/dtoa.c',
    'source/external/dtoa/g_fmt.c',
    'source/external/llvh/include/llvh/Support/xxhash.h',
    'source/external/llvh/include/llvh/Support/MD5.h',
    'source/external/llvh/lib/Support/regcomp.c',
    'source/external/llvh/lib/Support/regex_impl.h',
    'source/external/llvh/lib/Support/regstrlcpy.c',
    'source/external/llvh/lib/Support/ConvertUTF.cpp',
    'source/lib/InternalJavaScript/05-IteratorHelperDependencies.js',
    'source/lib/InternalJavaScript/20-MathPrototypeSumPrecise.js',
    'source/external/dragonbox/dragonbox/dragonbox.h',
    'source/external/fast_float/fast_float/fast_float.h',
    'usr/share/doc/libicu74/copyright',
    'out/icu-LICENSE',
    'out/python-LICENSE',
    'stage/bin/hermes',
    'recipe/inputs.json',
  ]) {
    await Bun.write(join(tempDirectory, file), `fixture for ${file}\n`);
  }

  await Bun.write(join(tempDirectory, 'recipe/build.sh'), 'snapshot=ubuntu\n');

  await Bun.write(
    join(tempDirectory, 'build/CMakeCache.txt'),
    'CMAKE_BUILD_TYPE:STRING=Release\nHERMES_ENABLE_INTL:BOOL=ON\n',
  );

  return { tempDirectory, stubDirectory };
}

test('it packs the runtime with the license, notices and build inputs', async () => {
  const ctx = await setupTest();

  const archive = join(ctx.tempDirectory, 'out/hermes-v260318099.0.9-linux-x64.tar.xz');

  const result = await runBashScript({
    ...ctx,
    script: join(import.meta.dir, 'package.sh'),
    args: [],
    commands: ['cat', 'cp', 'sed', 'head', 'grep', 'sha256sum', 'tar', 'xz'],
    env: {},
  });

  expect(result).toStrictEqual({
    exitCode: 0,
    stderr: '',
    stdout: expect.stringContaining('bin/hermes'),
  });

  const files = await $`tar -tJf ${archive}`.text();
  const notices = await $`tar -xOJf ${archive} THIRD_PARTY_NOTICES`.text();
  const info = await $`tar -xOJf ${archive} BUILDINFO`.text();

  expect(files.trim().split('\n')).toStrictEqual([
    'bin/hermes',
    'LICENSE',
    'THIRD_PARTY_NOTICES',
    'BUILDINFO',
  ]);

  expect(notices).toContain('fixture for out/icu-LICENSE');
  expect(notices).toContain('fixture for out/python-LICENSE');
  expect(info).toContain('clang-17');
});
