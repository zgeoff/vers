import type { Device, DeviceStatus, PlayPorts } from '../types';

interface RunLoopParts {
  readonly device: Pick<Device, 'readStatus' | 'run' | 'signIn'>;
  readonly session: PlayPorts['session'];
  readonly store: Pick<PlayPorts['store'], 'readAccount'>;
  readonly wakeAll: () => void;
  readonly onStop: () => void;
}

type SignInAsked = ReturnType<Device['signIn']>;

// The device stops when nobody is signed in, or when another account is. This runs it again after
// each sign-in, so a page signs in and plays with no restart.
export function createRunLoop(parts: RunLoopParts) {
  // resolves once the run in hand has a status, or has ended
  let started = Promise.withResolvers<void>();

  // the same for the next run, once a sign-in has asked for one
  let next: typeof started | undefined;
  let idle = Promise.withResolvers<void>();

  const runSignIn: Device['signIn'] = async () => {
    const first = await parts.device.signIn();
    const session = await parts.session.readSession();

    if (!isSignedOut(first) || !session) {
      return first;
    }

    // the run in hand may still be on its way to this session
    await started.promise;

    const second = await parts.device.signIn();

    if (!isSignedOut(second)) {
      return second;
    }

    const saved = await parts.store.readAccount(session.accountID);

    next ??= Promise.withResolvers();

    const asked = next.promise;

    idle.resolve();
    parts.wakeAll();

    await asked;

    // the run signs in by itself when nothing of the account is saved, and once is enough
    return !saved || saved.isLeaving
      ? buildSignInAnswer(parts.device.readStatus())
      : parts.device.signIn();
  };

  let signing: { readonly accountID: string | null; readonly answer: SignInAsked } | undefined;

  // two tabs may both see one login, and the account is taken once for it
  const signIn: Device['signIn'] = async () => {
    const session = await parts.session.readSession();

    const accountID = session?.accountID ?? null;

    if (signing?.accountID === accountID) {
      return signing.answer;
    }

    const own = { accountID, answer: runSignIn() };

    signing = own;

    try {
      return await own.answer;
    } finally {
      if (signing === own) {
        signing = undefined;
      }
    }
  };

  const run = async (signal: AbortSignal) => {
    signal.addEventListener('abort', () => {
      idle.resolve();
    });

    while (!signal.aborted) {
      await parts.device.run(signal);

      started.resolve();
      parts.onStop();

      if (!next && !signal.aborted) {
        idle = Promise.withResolvers();

        await idle.promise;
      }

      started = next ?? Promise.withResolvers();
      next = undefined;
    }

    started.resolve();
  };

  return {
    run,
    signIn,
    markStarted: () => {
      started.resolve();
    },
    waitForStart: () => started.promise,
  };
}

type SignInAnswer = Awaited<SignInAsked>;

function isSignedOut(answer: SignInAnswer) {
  return answer.kind === 'stopped' && answer.reason === 'signed-out';
}

function buildSignInAnswer(status: DeviceStatus): SignInAnswer {
  const doing = status.doing;

  if (doing.kind === 'signed-out' || doing.kind === 'other-tab-plays') {
    return { kind: 'stopped', reason: doing.kind };
  }

  return doing.kind === 'stopped' && doing.reason !== 'step-differs'
    ? { kind: 'stopped', reason: doing.reason }
    : { kind: 'signed-in' };
}
