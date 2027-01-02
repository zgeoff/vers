import { expect, test } from 'bun:test';
import { collectDocPaths } from './collect-doc-paths';

test('it collects a rooted path named in prose', () => {
  const markdown = 'Read `docs/architecture/game/worldmap.md` first.';

  expect(collectDocPaths(markdown, 'AGENTS.md')).toStrictEqual([
    { line: 1, path: 'docs/architecture/game/worldmap.md' },
  ]);
});

test('it resolves a relative link against the document directory', () => {
  const markdown = 'See [sign-in](../services/auth.md#session-lifecycle).';

  expect(collectDocPaths(markdown, 'docs/architecture/game/avatar-rules.md')).toStrictEqual([
    { line: 1, path: 'docs/architecture/services/auth.md' },
  ]);
});

test('it drops the sentence period a trailing path picks up', () => {
  const markdown = 'The check lives in scripts/src/deploy/apply-build.ts.';

  expect(collectDocPaths(markdown, 'docs/README.md')).toStrictEqual([
    { line: 1, path: 'scripts/src/deploy/apply-build.ts' },
  ]);
});

test('it skips a placeholder, a glob, and an env file', () => {
  const markdown = [
    'Run `git worktree add .worktrees/<branch>`.',
    'Setters live in `modules/game-client/src/state/set-*.ts`.',
    'Pull `apps/web/.env` with env:pull.',
  ].join('\n');

  expect(collectDocPaths(markdown, 'AGENTS.md')).toStrictEqual([]);
});

test('it skips a bare file name and a package name', () => {
  const markdown = 'Rename `with-jest-context.ts`; `@vers/report` is `libs/report`.';

  expect(collectDocPaths(markdown, 'AGENTS.md')).toStrictEqual([{ line: 1, path: 'libs/report' }]);
});

test('it reports the line that names each path', () => {
  const markdown = ['intro', '', '- `services/game`', '- `services/replay`'].join('\n');

  expect(collectDocPaths(markdown, 'docs/README.md')).toStrictEqual([
    { line: 3, path: 'services/game' },
    { line: 4, path: 'services/replay' },
  ]);
});

test.each(['adapters/keys-http', 'modules/game-client/src', 'testing/foundation'])(
  'it collects the path %s',
  (path) => {
    expect(collectDocPaths(`The code is in \`${path}\`.`, 'AGENTS.md')).toStrictEqual([
      { line: 1, path },
    ]);
  },
);

test('it collects a path under the agents and claude skill folders', () => {
  const markdown = 'Read `.agents/skills/missing/SKILL.md` and `.claude/skills/missing/SKILL.md`.';

  expect(collectDocPaths(markdown, 'AGENTS.md')).toStrictEqual([
    { line: 1, path: '.agents/skills/missing/SKILL.md' },
    { line: 1, path: '.claude/skills/missing/SKILL.md' },
  ]);
});
