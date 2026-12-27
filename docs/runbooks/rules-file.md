# Check the rules file

Use a clean cloud checkout and the Bun version in `.bun-version`. From the root, run
`bun install --frozen-lockfile`, then `bun run rules:portable`. Set `HERMES_013` and `HERMES_V1` to
the two Linux executables below. With all three Playwright browsers installed, run
`bun run rules:check`. A missing runtime or a different result fails the check.

To check only Hermes, set `runtime` to the directory holding both distributions.

```sh
HERMES_013="$runtime/old/hermes" HERMES_V1="$runtime/build/bin/hermes" \
  bun run rules:check hermes-013 hermes-v1
```

## Compare the results

Compare the module hash across runners at the same revision. The check prints the SHA-256 of the
single ES module, its size in gzip bytes and the drop and map hashes. Look in the printed directory
under `tmp/rules/` for `<hash>.js` and `<hash>.results.json`. The limit is 48,000 gzip bytes. Run
`bun test testing/rules-file/src/run-rules-build.test.ts` to check two builds.

Bun compares the whole run with
[the recorded answers](../../modules/simulation/rules/chains/results.json). The other engines
compare with Bun. Run `bun run rules:record` only to record an intended change. Review the inputs,
refusals, fingerprints and final states together.

- `compiled` links the replay service entry point into a Bun executable and loads the file from
  disk. It exercises the runtime without starting the listener or calling the unfinished handlers.
- `bare` loads the module in a Node VM with only `TextEncoder` added. The VM disables code
  generation from strings and WebAssembly.
- `chromium`, `firefox` and `webkit` each import the module in a worker. For a separate check with
  installed Chrome, set `RULES_CHROME` to its executable and run `bun run rules:check chromium`.
- `hermes-013` and `hermes-v1` each verify the module bytes against the file name. Both CLIs take
  scripts. The repository's TypeScript compiler lowers the module and the fixture runner separately
  to ES2015 CommonJS. The host wraps each in its own function and supplies a UTF-8 `TextEncoder`
  and, when absent, `Object.hasOwn`. Each CLI executes the resulting script and prints the results.
  The original module stays intact.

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

## Check a pull request

1. Check the shared CI scripts for `rules:portable`. In `checks-web`, check the Bun, compiled replay
   and bare engine results against the recording. Both pull requests and main use
   `RULES_BASE=HEAD^1` to compare the compiler's type inventory and the previous saved states. The
   first file has no earlier recording.
2. When the file changes, require a matching full `bun run rules:check` on the reviewed commit
   before merging. The shared runners lack the two pinned Hermes builds and three Playwright
   browsers. Use a cloud runner with the distributions below and the repository's Playwright
   version. Run the browser workers with `bun run rules:check chromium firefox webkit` if Hermes
   runs on another machine. Match the module hash across every run.
3. Record the cold build time separately from replay. Reuse only binaries from the checked
   distributions. Keep the two-minute test budget. If a runtime is unavailable or the build exceeds
   the budget, report the missing proof and hold the merge.

## Linux distributions

Unpack
[Hermes 0.13.0](https://github.com/meta/hermes/releases/download/v0.13.0/hermes-cli-linux.tar.gz)
under `old`. For React Native 0.89.1 use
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

Check both standalone Linux runtimes. The unoptimised build can print `DEBUG build` for LLVM while
Hermes reports `Release`. Record both CLI versions and the module hash with the result.
