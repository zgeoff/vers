# Build the Linux Hermes runtime

Build and verify the Hermes V1 command-line runtime on Linux x64 for the
[rules checks](../design/avatar-chain/rules-versions.md). You can reproduce the build locally or
check a reviewed build on `main`. Keep the archive local until the owner clears public distribution.

## Reproduce the build

1. Use a clean checkout on Linux x64 with Docker, the Bun version in
   [`.bun-version`](../../.bun-version), curl, GNU tar, xz and the system CA bundle at
   `/etc/ssl/certs/ca-certificates.crt`. From the repo root, run `bun run --silent ci:build-hermes`.
   You need no project packages. Docker runs one compiler job with a 1600 MiB container limit.
2. Look for `Verified Hermes in` and the path to a fresh temporary directory. The command checks the
   source and the ICU and Python licenses against
   [the input hashes](../../scripts/hermes/inputs.json) before building. It checks the archive
   against [the output hashes](../../scripts/hermes/outputs.json) before extraction and the
   executable before running JavaScript. The probe must report release `260318099.0.9`, bytecode
   version 99 and the answer 42.
3. Open `BUILDINFO` in that directory to check the source revision, Ubuntu image and snapshot,
   packages, compiler flags and file hashes. Run the command again from scratch and compare the
   archive and executable hashes across the two builds. On any mismatch, stop. Check the downloads,
   build inputs and notices before proposing new hashes.
4. After merge, verify the review of the exact commit on protected `main` in `zgeoff/vers`. Branch
   protection alone requires no approvals. Select **Build Hermes runtime** in Actions, choose `main`
   and enter the full commit SHA to confirm you checked its review. GitHub skips the job if the
   commit differs. Require a completed build and compare both hashes in the log with the local
   build. The runner discards its files when the job ends.

## Check the archive before distribution

Keep the files in `hermes-v260318099.0.9-linux-x64.tar.xz` together. Ship the stripped `bin/hermes`
with `BUILDINFO`, the
[Hermes MIT license](https://github.com/meta/hermes/blob/68272abc6b3079246c1972be443f595be07dde08/LICENSE)
in `LICENSE` and the complete `THIRD_PARTY_NOTICES`.

Compare [the notice list](../../scripts/hermes/package.sh) with the sources and libraries in each
new build. Keep the copyright and permission notices, conditions, disclaimers and attribution text.
Include the
[ICU license and data notices](https://github.com/unicode-org/icu/blob/2d029329c82c7792b985024b2bdab5fc7278fbc8/LICENSE)
because the runtime links ICU statically. Keep the Python license and the summary of how Hermes
adapted Python's `math.fsum` for `Math.sumPrecise`. For LLVM, include Apache 2.0 with the LLVM
exceptions, preserve applicable NOTICE text and mark any source files you change. Never imply
endorsement by contributors.

Get explicit owner clearance before any upload. This repository is public. Signed-in readers can
download
[Actions artifacts](https://docs.github.com/en/actions/how-tos/manage-workflow-runs/download-workflow-artifacts),
which expire after 90 days by default. Anyone can download a public
[release asset](https://docs.github.com/en/repositories/releasing-projects-on-github/about-releases).

## Update a pin

1. Check the
   [React Native pin](https://github.com/react/react-native/blob/v0.89.1/packages/react-native/sdks/.hermesv1version)
   against the upstream Hermes tag and commit. Review changes to the inputs,
   [build flags](../../scripts/hermes/build.sh), notices, archive name and JavaScript probe
   together. Use the archive and executable hashes the builder prints before verification as the
   proposed pins. Repeat the clean build and review both hashes before merging.
2. Reserve tag `hermes-v260318099.0.9-linux-x64-r1` in `zgeoff/vers` for the first proposed release.
   Keep the publisher separate from pull request checks and get separate authorization to publish.
   Keep the archive available while any check pins it. The repository allows changes to releases.
   Never overwrite an asset. Give each replacement a fresh tag ending in the next revision number.
3. In a separate pull request, pin the exact release URL and both reviewed SHA-256 values in the
   rules check. Require both checks on every use, including cache hits. Stop on missing or different
   bytes. Time a cold download and the full rules run against the two-minute budget before enabling
   the check.

For the separate rules replay on Hermes 0.13.0, use the official
[Linux archive](https://github.com/meta/hermes/releases/download/v0.13.0/hermes-cli-linux.tar.gz).
Verify the archive before extracting it and `./hermes` before executing it. The CLI reports `0.12.0`
and bytecode version 96. Identify the release by these SHA-256 values and pass `-Xes6-class`.

| File                      | SHA-256                                                            |
| ------------------------- | ------------------------------------------------------------------ |
| `hermes-cli-linux.tar.gz` | `aead6eb0b8f563bb022354352eae32dad96c933330b6c1941b6db17674ca68ae` |
| `./hermes`                | `ae13b09993b46ae44d85880cc2adebf76290adb52ee0f7fad9f0dde270a2eb08` |
