# Check the rules file

Use a clean cloud checkout and the Bun version in `.bun-version`. From the root, run
`bun install --frozen-lockfile`, then `bun run rules:portable`. To check both Hermes runtimes, use
Linux x86-64 with GNU tar, xz and coreutils. Set `runtime` to the directory with both archives. Copy
the archive digest (`HERMES_V1_ARCHIVE_SHA256`) and executable digest (`HERMES_V1_SHA256`) from the
separately reviewed build record.

```sh
set -eu
export HERMES_013_ARCHIVE="$runtime/old.tar.gz" HERMES_013="$runtime/old/hermes"
export HERMES_V1_ARCHIVE="$runtime/hermes-v260318099.0.9-linux-x64.tar.xz"
export HERMES_V1_ARCHIVE_SHA256 HERMES_V1_SHA256
echo "aead6eb0b8f563bb022354352eae32dad96c933330b6c1941b6db17674ca68ae  $HERMES_013_ARCHIVE" | sha256sum -c -
mkdir -p "$runtime/old"
tar -xzf "$HERMES_013_ARCHIVE" -C "$runtime/old" ./hermes
timeout 120s bun run rules:check hermes-013 hermes-v1
```

With all three Playwright browsers and Node installed, run `bun run rules:check` in the same shell
for the full set. A missing pin, missing runtime or different result fails the check.

## Compare the results

Compare the module hash across runners at the same revision. The check prints the SHA-256 of the
single ES module, its size in gzip bytes and the drop and map hashes. Look in the printed directory
under `tmp/rules/` for `<hash>.js` and `<hash>.results.json`. The limit is 48,000 gzip bytes. Run
`bun test testing/rules-file/src/run-rules-build.test.ts` to check two builds.

Bun compares the whole run with
[the recorded answers](../../modules/simulation/rules/chains/results.json). The other engines
compare with Bun. Run `bun run rules:record` only to record an intended change. Review the inputs,
refusals, fingerprints and final states together.

- `compiled` builds a Bun test executable that calls the replay module's
  [loader](../../modules/replay/src/read-replay-rules.ts) and
  [chain player](../../modules/replay/src/create-chain-player.ts). It checks the file hash before
  import, compares the full recording and plays the recorded chains. The service binary check
  remains open.
- `bare` loads the module in a Node VM with only `TextEncoder` added. The VM disables code
  generation from strings and WebAssembly.
- `chromium`, `firefox` and `webkit` each import the unchanged bytes in a module worker. For a
  separate check with installed Chrome, set `RULES_CHROME` to its executable and run
  `bun run rules:check chromium`.
- `hermes-013` and `hermes-v1` each verify the module bytes against the file name. Both CLIs take
  scripts. The repository's TypeScript compiler lowers the module and the fixture runner separately
  to ES2015 CommonJS. The host wraps each in its own function and supplies a UTF-8 `TextEncoder`
  and, when absent, `Object.hasOwn`. Each CLI executes the resulting script and prints the results.
  Pass `-Xes6-class` to the old CLI to enable classes. The original module stays intact.

## Load a version from disk

Put the verified module at `<directory>/<hash>.js`. In a test or simulator, pass the directory and
the host's ES module importer to `createDiskRulesFiles`. Call `prepare(version)` before
`load(version.number)`. The disk adapter keeps each prepared version's hash in `<number>.sha256`
across restarts and checks the module bytes again on load. For missing or damaged files, the adapter
returns `not-available` on preparation and `not-here` on load. A second hash cannot replace a
prepared version.

If `<number>.sha256` is damaged, preparation fails. Stop the simulator and restore the verified
version's original hash to `<number>.sha256`. Write exactly 64 lowercase hex characters with no
trailing newline, then retry. To test the disk adapter and the in-memory fake, run
`bun test testing/rules-file/src/create-fake-rules-files.test.ts`.

## Inputs

Use [the chain fixture](../../modules/simulation/chain/src/fixtures/build-chain.ts) for avatar
`avatar1`, version 7, the opening tap, the revealed origin, its seed and contents roll 7. Check the
original envelopes, fact, step and stage state against their hashes. Keep the fixture's 1,200 ms
close in `stage-not-over` because the fight is still running then.

For `starter`, use the wolf from
[the starting build test](../../modules/simulation/avatar/src/pick-build.test.ts) with one wave, 30
life and 10 XP. The draft claims 7,200,000 ms with no last step. The linked replay sets `lastStepID`
to the second step’s ID before closing. The actual fight takes 2,501 ms after the 5,000 ms start.
Compare its two linked steps and the closing entry with the recording. Clearing the wolf's wave
guarantees a sword. Derive the stage key from 32 bytes of `01`, `avatar1` and the closing entry's
ID. Expect 2,000 `fight/damage`, 77,928 `bleeding/chance` from `jagged` at 558 and 6,036
`fight/life` from `sturdy` at 559.

Check the [worked example](../design/avatar-chain/drops.md#worked-example) separately. For a closing
ID of 64 lowercase a's, expect the key
`971bc4cfd811f0f2ffa41c3297743cd98e5c8e9ce1fae8405bf257f298a82d43`. With six wolves and `wolf-hunt`,
wolf zero drops a sword with 2,000 `fight/damage` and 8,730 `fight/life` from `sturdy` at 858.
Compare the two marked head rolls before settlement.

[The runner](../../testing/rules-file/src/run-fixtures.ts) also plays a weighted encounter with
variable waves, then repeats it with bleeding. It compares the steps and outcome. It rolls 2,000
guaranteed swords with the worked example's key and hashes the node reads in row order for x from
−50 through 49 and y from −40 through 39. Each map seed is the zero-based index times 198,491,317 in
signed 32-bit arithmetic.

## Check publication samples

Check that the file exports the twelve play methods and `buildFightSample`. Outside tests, call
`buildFightSample` only from the workshop. Validate the full content document with the workshop's
registered crafts. Pass the validated document, activity ID, pool ID, difficulty 1 or 100 and the 32
lowercase hex characters of the fight seed before rolling waves.

Compare both difficulties for activity `map-fight` and pool `woods` with seed
`6a4f12f57f350326fb569913988c2cfe`. Repeat at difficulty 1 with the weighted content, then with
bleeding added.

Check that damage groups by avatar or enemy kind and by skill or effect. Expect `enemy/avatar` for
an enemy kind named `avatar`. Expect `skill/<id>` when a skill shares an effect's ID, even if the
effect deals no damage. Expect drop chances only for lines from cleared waves that require no mark.

## Check a pull request

1. Check the shared CI scripts for `rules:portable`. In `checks-web`, check the Bun, compiled replay
   and bare engine results against the recording. Both pull requests and main use
   `RULES_BASE=HEAD^1` to compare the compiler's type inventory and the previous saved states. The
   first file has no earlier recording.
2. Check `rules-runtimes` in the same workflow. It runs all three workers and Hermes 0.13.0 in
   parallel with `checks-web` on every pull request and main run.
3. Until CI has a Hermes V1 distribution, run the Hermes command above in the cloud on the reviewed
   commit with the verified binaries. Before merging, confirm that the commit and module hash match
   across runners.
4. Record the cold build time separately from replay. Reuse only binaries from the checked
   distributions. Keep the two-minute test budget. If a runtime is unavailable or the build exceeds
   the budget, report the missing proof and hold the merge.

## Linux distributions

Unpack
[Hermes 0.13.0](https://github.com/meta/hermes/releases/download/v0.13.0/hermes-cli-linux.tar.gz)
under `old`. The published CLI prints `0.12.0`. The check requires HBC 96 and executable SHA-256
`ae13b09993b46ae44d85880cc2adebf76290adb52ee0f7fad9f0dde270a2eb08`. For React Native 0.89.1 use
[its pinned version](https://github.com/facebook/react-native/blob/v0.89.1/packages/react-native/sdks/.hermesv1version),
`hermes-v260318099.0.9`. Check the
[source archive](https://codeload.github.com/meta/hermes/tar.gz/68272abc6b3079246c1972be443f595be07dde08)
before building. From the directory with both archives, run

```sh
set -eu
sha=68272abc6b3079246c1972be443f595be07dde08
echo '537fb351b2e35ea530eaebaffae0bf20c351bb014ecdd36ca7fb7289bbdfb50e  modern.tar.gz' | sha256sum -c -
echo 'aead6eb0b8f563bb022354352eae32dad96c933330b6c1941b6db17674ca68ae  old.tar.gz' | sha256sum -c -
test "$(gzip -dc modern.tar.gz | git get-tar-commit-id)" = "$sha"
```

Build Hermes on `ubuntu@sha256:541f4bc68ba6724c7bbf055e3f8e9fd1be134f690a5521a22e7904249ed82f09`
with one CPU, 1,600 MiB of memory and no swap. Install Clang 17, CMake, Ninja, ICU headers, Python 3
and zlib headers. With the source unpacked in that environment, run

```sh
CC=clang-17 CXX=clang++-17 cmake -S "hermes-$sha" -B build -G Ninja \
  -DCMAKE_BUILD_TYPE=Release -DCMAKE_C_FLAGS_RELEASE="-O0 -DNDEBUG" \
  -DCMAKE_CXX_FLAGS_RELEASE="-O0 -DNDEBUG" -DCMAKE_UNITY_BUILD=OFF \
  -DHERMES_RELEASE_VERSION=260318099.0.9 -DHERMES_ENABLE_TEST_SUITE=OFF \
  -DHERMES_ENABLE_INTL=ON -DHERMES_USE_STATIC_ICU=ON
cmake --build build --target hermes --parallel 1
build/bin/hermes --version
```

Under `lib/VM`, change `-O0` to `-O2` in the compiler commands for `Interpreter.cpp`,
`Interpreter-slowpaths.cpp`, `Operations.cpp`, `JSObject.cpp`, `Runtime.cpp`, `Callable.cpp`,
`JSTypedArray.cpp` and `JSLib/TypedArray.cpp`. Keep the other flags. Relink and strip the
executable. LLVM can print `DEBUG build` while Hermes reports `Release`. Record both CLI versions
and the module hash with the result.

## Check the V1 distribution

Use a reviewed build outside pull requests. Check that each path below is a nonempty regular file in
the archive.

- Verify that `bin/hermes` is the Linux x86-64 runtime.
- Check `BUILDINFO` for the source revision and digest, image, tools, linked libraries, build flags
  and strip command.
- Check `LICENSE` for the complete Hermes MIT license, including Meta's copyright.
- Check `THIRD_PARTY_NOTICES` against the code in the binary. Check the link inputs and the exact
  static ICU package and data. Include the LLVM and support library notices, the regex license and
  the full Lucent notices from `dtoa.c` and `g_fmt.c`. Check Boost, Dragonbox, fast_float, AsmJit,
  zip, miniz and zlib against the build. Keep any required change notices.

Get approval before publishing the release. The proposed tag in `zgeoff/vers` is
`hermes-v260318099.0.9-linux-x64-r1`. Keep each revision available for old checks. For a
replacement, use a new revision tag and review both SHA-256 values again. A tag alone cannot
identify the bytes.

Before adding V1 to CI, check the approved asset from an empty cache on the reviewed commit. Time
both downloads, verification, extraction and replay together. Require the whole run to finish within
120 seconds. Keep publishing separate from the pull request jobs.
