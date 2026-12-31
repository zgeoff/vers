import { afterEach } from 'bun:test';
import { createTestNetwork } from '@zgeoff/testing/fetch';
import { handlers } from './handlers';
import { sentEmails } from './handlers/http/resend-emails';

export const network = createTestNetwork({ handlers });

afterEach(() => {
  sentEmails.clear();
});

export {
  ENDPOINT_URL as RESEND_ENDPOINT_URL,
  resolveResendEmails,
  sentEmails,
} from './handlers/http/resend-emails';

export type { CapturedEmail } from './handlers/http/resend-emails';
