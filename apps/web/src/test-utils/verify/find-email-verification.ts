import { findVerification } from '@vers/scripts';

interface CapturedEmail {
  readonly subject: string;
  readonly html: string;
  readonly text: string;
}

export interface EmailVerification {
  readonly subject: string;
  readonly code: string | null;
  readonly path: string | null;
}

// The last captured email decides: an older one to the same address holds a stale code. A reset
// email carries a link where the others carry a code, so the path is the link's path and query,
// which `browser goto` opens on the run's own web app.
export function findEmailVerification(
  emails: ReadonlyArray<CapturedEmail>,
): EmailVerification | null {
  const last = emails.at(-1);

  if (last === undefined) {
    return null;
  }

  const found = findVerification(last, 'any');

  if (found === null) {
    return null;
  }

  const link = found.url === null ? null : new URL(found.url);

  return {
    subject: last.subject,
    code: found.code,
    path: link === null ? null : `${link.pathname}${link.search}`,
  };
}
