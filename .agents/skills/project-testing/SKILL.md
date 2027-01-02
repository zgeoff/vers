---
name: project-testing
description:
  "vers's test facts and its own test topics beside the shared testing skill: the run mode, which
  test to pick, the web app's router, request-context and form helpers, world-map scenes, and the
  Playwright timeouts. Load it beside testing before you design, write or review a vers test."
metadata:
  kind: rule-set
---

# vers testing

## Facts

| Fact          | Where                                                                                                                                                               |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Test commands | `bun run e2e` runs the main Playwright config in [`apps/web/e2e/`](../../../apps/web/e2e/), with each suite's timeout in the `timeout` of a `playwright*.config.ts` |
| Test utils    | the packages under [`testing/`](../../../testing/), then the package's own `src/test-utils/`                                                                        |

## Departures

- Run each package's `bun test` suites with plain `bun test --randomize`, in one process. Use it in
  place of the `--parallel=<N> --no-isolate` from the run-mode rule in the `testing` skill. Turbo
  runs four packages at once in CI, and plain mode uses the least memory. Find the times in the
  comment above the Unit Tests step in
  [`checks-web.yml`](../../../.github/workflows/checks-web.yml).

## The run mode

- Before you hand off a new Bun suite, run `bun test --parallel=4 --no-isolate <file>...` once with
  only the new suite's files. Make the suite pass in both modes so you can switch without a rewrite.

## Pick the test

- Use
  [the table of what each test proves](../../../docs/design/avatar-chain/tests.md#where-to-prove-a-rule)
  to pick the smallest test that reaches the fault.
- When you add a call that needs a session to `libs/accounts-contract`, add an input for it to
  `authedSamples` in the
  [accounts router's test](../../../services/accounts/src/create-accounts-router.test.ts). The test
  then checks that a caller with no session gets `UNAUTHORIZED`.

## The web app

- Name a [`createSignedInUser`](../../../apps/web/src/test-utils/create-signed-in-user.ts) result
  `signedIn`.
- Mount a component that reads the router through
  [`renderWithRouter`](../../../apps/web/src/test-utils/render-with-router.tsx). It returns the
  `router` beside the render result.
- Stub the request context only through
  [`withRequestContext`](../../../apps/web/src/test-utils/with-request-context.ts), which the
  preload installs. Run the render and the assertions inside its callback. To read the
  `{ cookies, value }` result, await the call. To assert a rejection, write
  `await expect(withRequestContext(…)).rejects`, with the matcher.

  ```tsx
  const signedIn = await createSignedInUser();

  await withRequestContext({ cookies: signedIn.cookies }, async () => {
    const rendered = renderWithRouter(<AccountScreen />);

    expect(await rendered.findByText(signedIn.user.username)).toBeInTheDocument();
  });
  ```

- Test a form through the `lastResult` that
  [`useFormSubmit`](../../../apps/web/src/lib/forms/use-form-submit.ts) takes. Render the form with
  a hand-built `lastResult` in the shape of Conform's `submission.reply()`: a form-level message
  under the empty-string key, and a field message under the field name. That reaches each branch
  with no submit and no server.
- Pass the form a stub action that never resolves to test the pending state. Pass one that returns a
  `Response` to test the generic error the hook shows for it.

## World-map scenes

- Render a component in
  [`components-three/`](../../../modules/game-client/src/map/components-three/) through
  `ReactThreeTestRenderer` from `@react-three/test-renderer`, fire events with
  `renderer.fireEvent(mesh, 'pointerEnter', …)`, and assert on store state.

## The game's page and the desktop app

- Before you run a browser suite on your computer, install its browsers and what they need with
  `bun run verify:install-browser --with-deps` for Chromium, or
  `bun x playwright install --with-deps <browser>` for another.
- Run the [game page's suite](../../../testing/device-suite/e2e/), which also holds the toys'
  journeys, with `bun run --cwd testing/device-suite test:browser <name>`. Pass `chromium`,
  `firefox` or `webkit` as the name. Pass `desktop` to play the journeys that both apps share on a
  test build of the desktop app's program, in Chromium.
- Before the first run, run `bun run codegen:styles`, which also generates the files that the
  services start with. Put `xvfb-run -a` before the command for `firefox`, which draws the map only
  on a display.
- To play in the app's own window, push your branch. Then run
  `gh workflow run main.yml --ref <branch> -f tests=desktop`. When the run ends, open the pictures
  that its `desktop` job in [`main.yml`](../../../.github/workflows/main.yml) uploads.
- To play in the window on your own Linux or Windows computer, install Rust and what the `desktop`
  job installs. Run `bun run build:desktop 2`, because the update test needs a build above 1. Then
  run `bun run --cwd testing/device-suite test:host`, as the job does for your system.

## Playwright timeouts

- Run the suites in [`apps/web/e2e/`](../../../apps/web/e2e/) with Playwright. Never use `bun test`
  for these suites. Run `bun run e2e` from the repo root for the main config. For each other
  `playwright*.config.ts`, run its `e2e:*` script in
  [`apps/web/package.json`](../../../apps/web/package.json).
- Run the [browser storage suite](../../../testing/device-browser-test/e2e/) with
  `bun run --cwd testing/device-browser-test test:browser`. It checks Chromium, Firefox and WebKit.
- Run the [workshop page's suite](../../../apps/workshop-web/e2e/) with
  `bun run --cwd apps/workshop-web test:page`.
- Expect no lint to check a Playwright timeout. The lint rule `zgeoff/max-test-timeout` checks only
  tests that import from `bun:test`.
- Set the `timeout` in each `playwright*.config.ts` to twice the slowest test in the last 5 green CI
  runs, rounded up to a whole second. Leave out a test that sets a timeout of its own. The `list`
  reporter prints each test's time in the CI log.
- When one test runs far slower than the rest, remove each fixed wait in it, or wait on a condition.
  When it is still slow, give that test its own `test.setTimeout`, with its measured time in a
  comment.
