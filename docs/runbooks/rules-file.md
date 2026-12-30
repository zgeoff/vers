# Check the rules file

Use a clean cloud checkout and the Bun version in `.bun-version`. From the root, run
`bun install --frozen-lockfile`, then `bun run rules:portable`. To check both Hermes runtimes, use
Linux x86-64 with GNU tar, xz and coreutils. Set `runtime` to the directory with both archives.

```sh
set -eu
export HERMES_013_ARCHIVE="$runtime/old.tar.gz" HERMES_013="$runtime/old/hermes"
export HERMES_V1_ARCHIVE="$runtime/hermes-v260318099.0.9-linux-x64.tar.xz"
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

- For `compiled`, compare the Bun test executable's results with the full recording. Require `match`
  for all 19 chains.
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

For [step 6](../design/avatar-chain/rules-versions.md#what-the-shared-chains-prove), run the checks
in every runtime on the final commit. Require matching SHA-256 hashes for both builds and check the
gzip size against the limit. Compare the chains, drop and map hashes and workshop samples with the
recording. Run the contract tests for the [disk adapter and fake](#load-a-version-from-disk).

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
   distributions. Keep the two-minute test budget. If a runtime is unavailable or the checks exceed
   the budget, report the missing proof and hold the merge.

From step 8 onward, check that CI starts the compiled replay service at its normal entry point on
every pull request and release. Verify the
[chain, mismatch and retry cases](../design/avatar-chain/rules-versions.md#what-the-shared-chains-prove).

## Linux distributions

Unpack
[Hermes 0.13.0](https://github.com/meta/hermes/releases/download/v0.13.0/hermes-cli-linux.tar.gz)
under `old`. The published CLI prints `0.12.0`. The check requires HBC 96 and executable SHA-256
`ae13b09993b46ae44d85880cc2adebf76290adb52ee0f7fad9f0dde270a2eb08`. Record both CLI versions and the
module hash with the result.

For React Native 0.89.1, use the reviewed [Linux build of Hermes V1](./hermes-runtime.md). Compare
the [consumer pins](../../testing/rules-file/src/runtime/run-hermes.ts) with `archiveSHA256` and
`runtimeSHA256` in the [build record](../../scripts/hermes/outputs.json). Verify both hashes even on
cache hits. Use the embedded manifest for reference only.

Before adding V1 to CI, check the approved asset from an empty cache on the reviewed commit. Time
both downloads, verification, extraction and replay together. Require the whole run to finish within
120 seconds. Keep publishing separate from the pull request jobs.
