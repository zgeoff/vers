// A harness runs the call when a PreToolUse hook exits with any status but 2, so a static import
// that fails would let the call through. This file therefore imports only Node builtins.
import type { SpawnSyncReturns } from 'node:child_process';
import { spawnSync } from 'node:child_process';
import { existsSync, linkSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { parseArgs } from 'node:util';

type SpawnResult = Pick<SpawnSyncReturns<Buffer>, 'error' | 'status' | 'signal'>;

type Harness = 'claude-code' | 'codex';

interface AgentHookOptions {
  readonly harness: Harness;
}

interface AgentHooksModule {
  readonly runAgentHook: (options: AgentHookOptions) => Promise<never>;
}

export interface InstallDependencies {
  readonly createDirectory: (directoryPath: string) => void;
  readonly readFile: (filePath: string) => string;
  readonly writeFile: (filePath: string, text: string) => void;
  readonly link: (existingPath: string, newPath: string) => void;
  readonly remove: (filePath: string) => void;
  readonly signalProcess: (pid: number) => void;
  readonly sleep: (durationMs: number) => Promise<void>;
  readonly now: () => number;
  readonly runInstall: (timeoutMs: number) => SpawnResult;
  readonly runRetry: (args: readonly string[]) => SpawnResult;
  readonly readPayload: () => string;
  readonly probeMerge: () => boolean;
  readonly writeError: (message: string) => void;
  readonly importAgentHooks: () => Promise<AgentHooksModule>;
}

export async function start(
  argv: readonly string[],
  dependencies: InstallDependencies,
): Promise<never> {
  const args = parseHookArgs(argv);

  if (args.kind === 'error') {
    dependencies.writeError(args.message);

    return process.exit(2);
  }

  const agentHooksImport = await loadAgentHooks(dependencies);

  const step = pickRecoveryStep(agentHooksImport, args.afterInstall);

  if (step.kind === 'run-hook') {
    return step.agentHooks.runAgentHook({ harness: args.harness });
  }

  if (step.kind === 'install-and-retry') {
    return runRetryAfterInstall(argv, dependencies);
  }

  dependencies.writeError(
    `The agent hook could not load @zgeoff/agent-hooks: ${String(step.error)}`,
  );

  return exitWithFallbackVerdict(dependencies);
}

type AgentHooksImport<Module> =
  | { readonly kind: 'loaded'; readonly agentHooks: Module }
  | { readonly kind: 'failed'; readonly error: unknown };

async function loadAgentHooks(
  dependencies: InstallDependencies,
): Promise<AgentHooksImport<AgentHooksModule>> {
  try {
    return { kind: 'loaded', agentHooks: await dependencies.importAgentHooks() };
  } catch (error) {
    return { kind: 'failed', error };
  }
}

const AFTER_INSTALL_OPTION = 'after-install';

type HookArgs =
  | { readonly kind: 'args'; readonly harness: Harness; readonly afterInstall: boolean }
  | { readonly kind: 'error'; readonly message: string };

export function parseHookArgs(args: readonly string[]): HookArgs {
  try {
    const values = parseArgs({
      args: [...args],
      options: { harness: { type: 'string' }, [AFTER_INSTALL_OPTION]: { type: 'boolean' } },
    }).values;

    const harness = values.harness ?? 'claude-code';

    if (harness === 'claude-code' || harness === 'codex') {
      return { kind: 'args', harness, afterInstall: values[AFTER_INSTALL_OPTION] ?? false };
    }

    return {
      kind: 'error',
      message: `The agent hook does not know the harness ${harness}. Use codex or claude-code.`,
    };
  } catch (error) {
    return { kind: 'error', message: `The agent hook cannot read its arguments: ${String(error)}` };
  }
}

type RecoveryStep<Module> =
  | { readonly kind: 'run-hook'; readonly agentHooks: Module }
  | { readonly kind: 'install-and-retry' }
  | { readonly kind: 'refuse'; readonly error: unknown };

export function pickRecoveryStep<Module>(
  agentHooksImport: AgentHooksImport<Module>,
  afterInstall: boolean,
): RecoveryStep<Module> {
  if (agentHooksImport.kind === 'loaded') {
    return { kind: 'run-hook', agentHooks: agentHooksImport.agentHooks };
  }

  return afterInstall
    ? { kind: 'refuse', error: agentHooksImport.error }
    : { kind: 'install-and-retry' };
}

const ROOT = path.resolve(import.meta.dirname, '../..');

// Both harnesses stop a command hook after 600 s by default and then run the call, so the install
// and its waits end sooner and refuse.
const INSTALL_BUDGET_MS = 540_000;

async function runRetryAfterInstall(
  argv: readonly string[],
  dependencies: InstallDependencies,
): Promise<never> {
  const installFailure = await runInstallOnce(
    path.join(ROOT, 'node_modules', '.agent-hooks-install.lock'),
    dependencies.now() + INSTALL_BUDGET_MS,
    dependencies,
  ).catch(String);

  if (installFailure !== null) {
    dependencies.writeError(`The agent hook's bun install failed: ${installFailure}`);
  }

  const outcome = runRetryProcess(import.meta.filename, argv, dependencies);

  if (outcome.kind === 'fallback') {
    dependencies.writeError(`The agent hook could not start its retry: ${String(outcome.error)}`);

    return exitWithFallbackVerdict(dependencies);
  }

  if (outcome.kind === 'stopped') {
    dependencies.writeError(`The agent hook's retry stopped on ${outcome.signal}, so it refuses.`);

    return process.exit(2);
  }

  return process.exit(outcome.status);
}

const GUARD_SUFFIX = '.guard';

export async function runInstallOnce(
  lockPath: string,
  deadlineMs: number,
  dependencies: InstallDependencies,
): Promise<string | null> {
  dependencies.createDirectory(path.dirname(lockPath));

  const step = await claimInstallLock(lockPath, deadlineMs, dependencies);

  if (step === 'stop') {
    dependencies.writeError(
      `A stopped agent hook left ${lockPath}${GUARD_SUFFIX} behind, so this one skips the install. Remove that file.`,
    );

    return null;
  }

  if (step === 'out-of-time') {
    return `the deadline passed before this agent hook could claim ${lockPath}`;
  }

  if (step === 'wait-for-install') {
    dependencies.writeError('Another agent hook runs bun install here, so this one waits for it.');

    return runAfterInstallWait(lockPath, deadlineMs, dependencies);
  }

  if (step !== 'install') {
    return failUnhandledStep(step);
  }

  // A harness that kills this hook leaves the install running under a lock that reads stale, so
  // the next hook can install beside it. The budget keeps the hook inside the harness timeout, so
  // only a person's interrupt leaves an install behind.
  const timeoutMs = Math.max(1, deadlineMs - dependencies.now());

  try {
    return findInstallFailure(dependencies.runInstall(timeoutMs));
  } finally {
    dependencies.remove(lockPath);
  }
}

// This file can import no package, so it cannot take a shared file lock and keeps its own. Two hooks
// can both find the install lock stale, so every change to it happens under a guard lock; without
// the guard, one hook could remove the lock that another hook has just taken.
export async function claimInstallLock(
  lockPath: string,
  deadlineMs: number,
  dependencies: InstallDependencies,
): Promise<'stop' | 'out-of-time' | 'wait-for-install' | 'install'> {
  const guardPath = `${lockPath}${GUARD_SUFFIX}`;

  for (let attempt = 0; !createLock(guardPath, dependencies); attempt += 1) {
    const step = pickInstallStep({
      lock: 'guard',
      state: readLockState(guardPath, dependencies),
      timedOut: dependencies.now() >= deadlineMs,
    });

    if (step === 'stop' || step === 'out-of-time') {
      return step;
    }

    if (step === 'wait-for-guard' && attempt === 0) {
      dependencies.writeError(
        'Another agent hook claims the install lock here, so this one waits its turn.',
      );
    }

    if (step !== 'retry-guard' && step !== 'wait-for-guard') {
      return failUnhandledStep(step);
    }

    await dependencies.sleep(10);
  }

  try {
    const step = pickInstallStep({
      lock: 'install',
      state: readLockState(lockPath, dependencies),
      timedOut: dependencies.now() >= deadlineMs,
    });

    if (step === 'wait-for-install' || step === 'out-of-time') {
      return step;
    }

    if (step !== 'install') {
      return failUnhandledStep(step);
    }

    dependencies.remove(lockPath);

    if (!createLock(lockPath, dependencies)) {
      throw new Error(`${lockPath} appeared while this agent hook held its guard`);
    }

    return 'install';
  } finally {
    dependencies.remove(guardPath);
  }
}

// A hard link fails when the lock exists and makes the lock appear with its process id already in
// it, so a hook never reads a lock that is still empty. Any other failure repeats on every try, so
// it ends the install instead of a retry.
function createLock(lockPath: string, dependencies: InstallDependencies): boolean {
  const draftPath = `${lockPath}.${process.pid}`;

  try {
    dependencies.writeFile(draftPath, String(process.pid));
    dependencies.link(draftPath, lockPath);

    return true;
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'EEXIST') {
      return false;
    }

    throw error;
  } finally {
    dependencies.remove(draftPath);
  }
}

type LockState = 'absent' | 'held' | 'stale';

type LockPID = number | 'absent' | 'malformed';

export function readLockState(lockPath: string, dependencies: InstallDependencies): LockState {
  const pid = parseLockPID(readLockText(lockPath, dependencies));
  const signalError = typeof pid === 'number' ? readSignalError(pid, dependencies) : null;

  return pickLockState(pid, signalError);
}

function readLockText(lockPath: string, dependencies: InstallDependencies): string | null {
  try {
    return dependencies.readFile(lockPath);
  } catch (error) {
    if (error instanceof Error && 'code' in error && error.code === 'ENOENT') {
      return null;
    }

    throw error;
  }
}

export function parseLockPID(text: string | null): LockPID {
  if (text === null) {
    return 'absent';
  }

  const pid = Number(text);

  return Number.isSafeInteger(pid) && pid > 0 ? pid : 'malformed';
}

function readSignalError(pid: number, dependencies: InstallDependencies): string | null {
  try {
    dependencies.signalProcess(pid);

    return null;
  } catch (error) {
    return error instanceof Error && 'code' in error ? String(error.code) : String(error);
  }
}

// A hook that the harness killed leaves its lock behind, so a lock counts as held only while the
// process it names runs. EPERM comes from a process that runs as another user.
export function pickLockState(pid: LockPID, signalError: string | null): LockState {
  if (pid === 'absent') {
    return 'absent';
  }

  if (pid === 'malformed') {
    return 'stale';
  }

  return signalError === null || signalError === 'EPERM' ? 'held' : 'stale';
}

type InstallStep =
  | 'retry-guard'
  | 'wait-for-guard'
  | 'stop'
  | 'out-of-time'
  | 'wait-for-install'
  | 'install'
  | 'skip-install'
  | 'claim-again';

type InstallSteps = Readonly<Record<string, Readonly<Record<LockState, InstallStep>>>>;

// The guard can vanish between a failed link and the read, so an absent guard means another try.
const INSTALL_STEPS = {
  guard: { absent: 'retry-guard', held: 'wait-for-guard', stale: 'stop' },
  install: { absent: 'install', held: 'wait-for-install', stale: 'install' },
  waited: { absent: 'skip-install', held: 'wait-for-install', stale: 'claim-again' },
} as const satisfies InstallSteps;

const LATE_INSTALL_STEPS = {
  guard: { absent: 'out-of-time', held: 'out-of-time', stale: 'stop' },
  install: { absent: 'out-of-time', held: 'out-of-time', stale: 'out-of-time' },
  waited: { absent: 'skip-install', held: 'out-of-time', stale: 'claim-again' },
} as const satisfies InstallSteps;

type InstallLock = keyof typeof INSTALL_STEPS;

interface Claim<Lock extends InstallLock, State extends LockState> {
  readonly lock: Lock;
  readonly state: State;
  readonly timedOut: boolean;
}

type StepOf<Lock extends InstallLock, State extends LockState> =
  | (typeof INSTALL_STEPS)[Lock][State]
  | (typeof LATE_INSTALL_STEPS)[Lock][State];

export function pickInstallStep<Lock extends InstallLock, State extends LockState>(
  claim: Claim<Lock, State>,
): StepOf<Lock, State> {
  return claim.timedOut
    ? LATE_INSTALL_STEPS[claim.lock][claim.state]
    : INSTALL_STEPS[claim.lock][claim.state];
}

async function runAfterInstallWait(
  lockPath: string,
  deadlineMs: number,
  dependencies: InstallDependencies,
): Promise<string | null> {
  for (;;) {
    const step = pickInstallStep({
      lock: 'waited',
      state: readLockState(lockPath, dependencies),
      timedOut: dependencies.now() >= deadlineMs,
    });

    if (step === 'skip-install') {
      return null;
    }

    if (step === 'claim-again') {
      return runInstallOnce(lockPath, deadlineMs, dependencies);
    }

    if (step === 'out-of-time') {
      return `another agent hook held ${lockPath} past the deadline`;
    }

    if (step !== 'wait-for-install') {
      return failUnhandledStep(step);
    }

    await dependencies.sleep(100);
  }
}

// Each step function returns a union, so a branch that misses a new member fails the type check
// here instead of falling through to the install.
function failUnhandledStep(step: never): never {
  throw new Error(`The agent hook has no branch for the install step ${String(step)}`);
}

// spawnSync reports a launch failure in `error` and a signal as a null status, and throws neither.
export function findInstallFailure(result: SpawnResult): string | null {
  if (result.error !== undefined) {
    return String(result.error);
  }

  if (result.status === null) {
    return `bun install stopped on ${String(result.signal)}`;
  }

  return result.status === 0 ? null : `bun install exited with status ${String(result.status)}`;
}

// Bun can keep a failed package lookup for the life of the process, so the retry is a new
// process, which reads the hook payload from the same stdin.
export function runRetryProcess(
  stubPath: string,
  argv: readonly string[],
  dependencies: InstallDependencies,
): RetryOutcome {
  return pickRetryOutcome(dependencies.runRetry(buildRetryArgs(stubPath, argv)));
}

// A `--` in the arguments ends the options, so the retry flag goes before them.
export function buildRetryArgs(stubPath: string, argv: readonly string[]): readonly string[] {
  return ['--no-install', stubPath, `--${AFTER_INSTALL_OPTION}`, ...argv];
}

type RetryOutcome =
  | { readonly kind: 'exit'; readonly status: number }
  | { readonly kind: 'stopped'; readonly signal: string }
  | { readonly kind: 'fallback'; readonly error: Error };

// With no timeout or output limit on the spawn, an error means the retry never started, so it has
// not read the payload and the fallback can still read it.
export function pickRetryOutcome(retry: SpawnResult): RetryOutcome {
  if (retry.error !== undefined) {
    return { kind: 'fallback', error: retry.error };
  }

  return retry.status === null
    ? { kind: 'stopped', signal: String(retry.signal) }
    : { kind: 'exit', status: retry.status };
}

const REFUSAL =
  'To work here, run exactly `bun install` or `bun install --frozen-lockfile` as its own Bash command, with no cd, pipe, redirect or other flag. While a merge, rebase, cherry-pick or revert is unfinished, an edit and a plain `git` command such as `git add` or `git rebase --continue` also run, so resolve the conflict first.';

// The package reads stdin before it can throw, so a failure after that read finds no payload here
// and refuses.
function exitWithFallbackVerdict(dependencies: InstallDependencies): never {
  if (readFallbackVerdict(dependencies) === 'allow') {
    return process.exit(0);
  }

  dependencies.writeError(REFUSAL);

  return process.exit(2);
}

export function readFallbackVerdict(dependencies: InstallDependencies): 'allow' | 'refuse' {
  return pickFallbackVerdict(dependencies.readPayload(), dependencies.probeMerge());
}

const EDIT_TOOLS = new Set<unknown>(['Edit', 'Write', 'MultiEdit', 'apply_patch']);

// An agent can still run bun install by hand, and read the tree, while the package cannot load.
// Conflict markers in bun.lock or a package.json make every install fail, so an unfinished merge
// also lets through the edits and git commands that resolve it.
export function pickFallbackVerdict(payloadText: string, midMerge: boolean): 'allow' | 'refuse' {
  const payload: unknown = parseJSON(payloadText);
  const event = findField(payload, 'hook_event_name');

  if (event !== undefined && event !== 'PreToolUse') {
    return 'allow';
  }

  const tool = findField(payload, 'tool_name');
  const command = findField(findField(payload, 'tool_input'), 'command');

  return (midMerge && EDIT_TOOLS.has(tool)) ||
    (tool === 'Bash' && typeof command === 'string' && isAllowedCommand(command, midMerge))
    ? 'allow'
    : 'refuse';
}

function parseJSON(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

function findField(value: unknown, key: string): unknown {
  return isRecord(value) ? value[key] : undefined;
}

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const PLAIN_COMMAND = /^(?:(?:cat|ls|pwd)(?: |$)|bun install(?: --frozen-lockfile)*$)/u;

const MERGE_COMMAND =
  /^git (?:-c core\.editor=true )?(?:(?:add|checkout|commit|diff|log|reset|restore|rev-parse|rm|show|status)(?: |$)|(?:cherry-pick|merge|rebase|revert) --(?:abort|continue|skip)$)/u;

const PLAIN_WORDS = /^[\w./@:=+,-]+(?: [\w./@:=+,-]+)*$/u;

// A shell can build a path from a variable, a glob or a substitution, and runs a second command
// after a line break, so a command passes only as plain words between single spaces. Options such as
// git's -c and rebase's --exec run another program, so only git commands that resolve a merge pass.
function isAllowedCommand(command: string, midMerge: boolean): boolean {
  const resolvesMerge = midMerge && MERGE_COMMAND.test(command);

  return PLAIN_WORDS.test(command) && (resolvesMerge || PLAIN_COMMAND.test(command));
}

// A stopped git am also leaves a rebase-apply folder, but only a rebase puts `rebasing` in it.
const MERGE_PATHS =
  'MERGE_HEAD CHERRY_PICK_HEAD REVERT_HEAD rebase-merge rebase-apply/rebasing'.split(' ');

export function probeUnfinishedMerge(root: string): boolean {
  return MERGE_PATHS.some((name) => existsSync(path.resolve(root, readGitFolder(root), name)));
}

// A worktree's .git is a file. Git itself could answer for the repo in GIT_DIR or a parent folder.
function readGitFolder(root: string): string {
  try {
    return readFileSync(path.join(root, '.git'), 'utf8').replace('gitdir:', '').trim();
  } catch {
    return '.git';
  }
}

// Bun also resolves a bare name through each parent folder's node_modules, so a clone nested in
// another checkout would run that checkout's copy and never install its own.
function importOwnAgentHooks(): Promise<AgentHooksModule> {
  if (!probeOwnAgentHooks(ROOT)) {
    return Promise.reject(
      new Error(`Cannot find package '@zgeoff/agent-hooks' in ${path.join(ROOT, 'node_modules')}`),
    );
  }

  return import('@zgeoff/agent-hooks');
}

export function probeOwnAgentHooks(root: string): boolean {
  return existsSync(path.join(root, 'node_modules/@zgeoff/agent-hooks/package.json'));
}

export const NODE_INSTALL_DEPENDENCIES: InstallDependencies = {
  createDirectory: (directoryPath) => {
    mkdirSync(directoryPath, { recursive: true });
  },
  readFile: (filePath) => readFileSync(filePath, 'utf8'),
  writeFile: writeFileSync,
  link: linkSync,
  remove: (filePath) => {
    rmSync(filePath, { force: true });
  },
  signalProcess: (pid) => {
    process.kill(pid, 0);
  },
  sleep: Bun.sleep,
  now: Date.now,
  runRetry: (args) => spawnSync(process.execPath, args, { stdio: 'inherit' }),
  readPayload: () => {
    try {
      return readFileSync(0, 'utf8');
    } catch {
      return '';
    }
  },
  probeMerge: () => probeUnfinishedMerge(ROOT),
  writeError: console.error,
  importAgentHooks: importOwnAgentHooks,
  runInstall: (timeoutMs) =>
    spawnSync('bun', ['install', '--frozen-lockfile'], {
      cwd: ROOT,
      stdio: ['ignore', 2, 2],
      timeout: timeoutMs,
    }),
};

// A top-level await holds back every line under it, so the entry point sits last.
if (import.meta.main) {
  await start(process.argv.slice(2), NODE_INSTALL_DEPENDENCIES).catch((error: unknown) => {
    NODE_INSTALL_DEPENDENCIES.writeError(`The agent hook failed: ${String(error)}`);

    return exitWithFallbackVerdict({ ...NODE_INSTALL_DEPENDENCIES, probeMerge: () => false });
  });
}
