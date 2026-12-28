import type { ContentDocument } from '@vers/rules';
import { recordRetry } from '../payment/record-payment';
import type { AddVersion, BuiltRulesFile, DeliverReply, Replay, RulesVersion } from '../types';

type Answer = Awaited<ReturnType<AddVersion>>;

interface AdmissionParts {
  readonly rulesFile: BuiltRulesFile;
  readonly content: ContentDocument;
  readonly replay: Pick<Replay, 'playChains'>;
  readonly readVersion: () => RulesVersion | null;
  readonly writeVersion: (
    version: RulesVersion,
    file: BuiltRulesFile,
    content: ContentDocument,
  ) => undefined;
  readonly schedule: (delayMs: number, retry: () => Promise<Answer>) => () => void;
}

interface Retry {
  kind: 'busy' | 'stopped' | 'unknown';
  delayMs: number;
}

export function createVersionAdmission(parts: AdmissionParts) {
  const rulesFile = parts.rulesFile;
  const content = parts.content;
  const win = rulesFile.results.chains.find((chain) => chain.input.name === 'win');

  if (!win || JSON.stringify(win.input.content) !== JSON.stringify(content)) {
    throw new Error('Content differs from admission observation');
  }

  let admitted = parts.readVersion();

  if (
    admitted &&
    (admitted.fileHash !== rulesFile.hash ||
      admitted.contentVersion !== content.contentVersion ||
      admitted.lowestAppNumber !== rulesFile.results.lowestAppNumber)
  ) {
    throw new Error('Stored version differs from the game image');
  }

  let stopped = false;
  let pending: Promise<Answer> | null = null;
  let retry: Retry | null = null;
  let cancel: (() => void) | null = null;

  const run = async (): Promise<Answer> => {
    if (stopped || cancel) {
      return { kind: 'not-checked' };
    }

    if (pending) {
      return pending;
    }

    pending = runCheck();

    try {
      return await pending;
    } finally {
      pending = null;
    }
  };

  const runCheck = async (): Promise<Answer> => {
    if (admitted) {
      return { kind: 'unchanged', number: admitted.number };
    }

    const hash = rulesFile.hash;
    const results = rulesFile.results;

    const answer = await parts.replay.playChains(
      { hash, source: rulesFile.source },
      results.chains,
    );

    if (stopped) {
      return { kind: 'not-checked' };
    }

    if (answer.kind === 'differs') {
      retry = null;

      return { kind: 'chain-differs', chain: answer.chain };
    }

    if (answer.kind !== 'match') {
      recordRetry(answer.kind);

      retry = pickRetry(answer.kind, retry);

      cancel = parts.schedule(retry.delayMs, () => {
        cancel = null;

        return run();
      });

      return { kind: 'not-checked' };
    }

    retry = null;

    const version = {
      number: 1,
      fileHash: hash,
      contentVersion: content.contentVersion,
      lowestAppNumber: results.lowestAppNumber,
      goodForMs: 3 * 24 * 60 * 60 * 1000,
    };

    parts.writeVersion(version, rulesFile, content);

    admitted = version;

    return { kind: 'added', number: version.number, contentVersion: version.contentVersion };
  };

  return {
    run,
    stop() {
      stopped = true;
      cancel?.();
      cancel = null;
    },
    readVersions() {
      return admitted ? [admitted] : [];
    },
    checkDelivery(number: number): Extract<DeliverReply['outcome'], { kind: 'wait' }> | null {
      if (admitted?.number === number) {
        return null;
      }

      return {
        kind: 'wait',
        reason: 'version-not-known-yet',
        retryAfterMs: retry?.delayMs ?? 1000,
      };
    },
  };
}

function pickRetry(kind: Retry['kind'], previous: Retry | null): Retry {
  const doubledMs = previous?.kind === kind ? previous.delayMs * 2 : null;

  if (kind === 'busy') {
    return { kind, delayMs: 1000 };
  }

  if (kind === 'stopped') {
    return { kind, delayMs: Math.min(doubledMs ?? 60_000, 3_600_000) };
  }

  return { kind, delayMs: Math.min(doubledMs ?? 10_000, 300_000) };
}
