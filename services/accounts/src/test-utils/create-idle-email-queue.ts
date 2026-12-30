import { getLogger } from '@logtape/logtape';
import { createEmailClient } from '@vers/email';
import type { JobQueue } from '@vers/jobs';
import { createEmailJobQueue } from '../email/create-email-job-queue';
import type { EmailJobPayloads } from '../email/create-email-job-queue';

// never connects, so a suite that sends no email skips building the queue's tables: a send on it
// throws, as it does on any queue that hasn't started
export function createIdleEmailQueue(): JobQueue<EmailJobPayloads> {
  const queue = createEmailJobQueue({
    connectionString: 'postgresql://idle.invalid/idle',
    emailClient: createEmailClient({ apiKey: 'test-api-key', from: 'test@example.com' }),
    logger: getLogger(['test-accounts-service']),
  });

  return { ...queue, start: () => Promise.resolve(), stop: () => Promise.resolve() };
}
