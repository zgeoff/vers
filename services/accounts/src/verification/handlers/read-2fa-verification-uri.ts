import type { SQLiteFile } from '@vers/sqlite';
import { queries } from '../../tables/queries';
import type { EmptyErrorPayload } from '../types';
import { buildAuthenticatorURI } from './build-authenticator-uri';

interface Read2FAVerificationURIOpts {
  readonly errors: {
    readonly NOT_FOUND: (payload: EmptyErrorPayload) => Error;
  };
  readonly input: { readonly target: string };
}

export function read2FAVerificationURI(
  file: SQLiteFile,
  opts: Read2FAVerificationURIOpts,
): { otpURI: string } {
  const [row] = file.read(
    queries
      .selectFrom('accounts_verifications')
      .selectAll()
      .where('type', '=', '2fa-setup')
      .where('target', '=', opts.input.target),
  );

  if (row === undefined) {
    throw opts.errors.NOT_FOUND({ data: {} });
  }

  return { otpURI: buildAuthenticatorURI(row) };
}
