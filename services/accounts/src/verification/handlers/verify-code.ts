import { verifyTOTP } from '@epic-web/totp';
import type { VerificationData, VerificationType } from '@vers/accounts-contract';
import type { SQLiteFile } from '@vers/sqlite';
import type { Clock } from '@zgeoff/std';
import { queries } from '../../tables/queries';
import { recordWrongCode } from '../metrics/record-wrong-code';
import type { EmptyErrorPayload } from '../types';
import { toVerificationData } from './to-verification-data';

const DELETING_TYPES: ReadonlySet<VerificationType> = new Set(['change-email', 'onboarding']);

interface VerifyCodeOpts {
  readonly errors: {
    readonly CODE_ALREADY_USED: (payload: EmptyErrorPayload) => Error;
    readonly CODE_EXPIRED: (payload: EmptyErrorPayload) => Error;
    readonly INVALID_CODE: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: {
    readonly code: string;
    readonly target: string;
    readonly type: VerificationType;
  };
}

export async function verifyCode(
  file: SQLiteFile,
  clock: Clock,
  opts: VerifyCodeOpts,
): Promise<VerificationData> {
  const [row] = file.read(
    queries
      .selectFrom('accounts_verifications')
      .selectAll()
      .where('type', '=', opts.input.type)
      .where('target', '=', opts.input.target),
  );

  if (row === undefined) {
    recordWrongCode();
    throw opts.errors.INVALID_CODE({ data: {} });
  }

  if (row.expires_at_ms !== null && row.expires_at_ms < clock.now()) {
    file.run((tx) => {
      tx.all(queries.deleteFrom('accounts_verifications').where('id', '=', row.id));
    });

    throw opts.errors.CODE_EXPIRED({ data: {} });
  }

  const result = await verifyTOTP({
    algorithm: row.algorithm,
    charSet: row.char_set,
    digits: row.digits,
    otp: opts.input.code,
    period: row.period,
    secret: row.secret,
  });

  if (result === null) {
    recordWrongCode();
    throw opts.errors.INVALID_CODE({ data: {} });
  }

  const nowMs = clock.now();
  const replayWindowMs = row.period * 2 * 1000;

  const change = DELETING_TYPES.has(opts.input.type)
    ? queries.deleteFrom('accounts_verifications').where('id', '=', row.id).returning('id')
    : queries
        .updateTable('accounts_verifications')
        .set({ last_verified_at_ms: nowMs, last_verified_code: opts.input.code })
        .where('id', '=', row.id)
        .where((eb) =>
          eb.or([
            eb('last_verified_code', 'is', null),
            eb('last_verified_at_ms', 'is', null),
            eb('last_verified_code', '!=', opts.input.code),
            eb('last_verified_at_ms', '<=', nowMs - replayWindowMs),
          ]),
        )
        .returning('id');

  const used = file.run((tx) => tx.all(change));

  if (used.length === 0) {
    throw opts.errors.CODE_ALREADY_USED({ data: {} });
  }

  return toVerificationData(row);
}
