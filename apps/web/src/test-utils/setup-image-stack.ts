import { startBuiltStack } from './verify/start-built-stack';

// Playwright loads its config again in each worker, which then reads these addresses
export default async function setupImageStack(): Promise<() => Promise<void>> {
  const stack = await startBuiltStack('stack');

  process.env['STACK_BASE_URL'] = stack.webURL;
  process.env['RESEND_STUB_URL'] = stack.resendURL;

  return stack.stop;
}
