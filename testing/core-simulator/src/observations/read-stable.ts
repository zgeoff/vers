import { InterruptedCallError } from '../calls/interrupted-call-error.ts';

export async function readStable<T>(
  read: () => Promise<T | null>,
  recover: () => Promise<boolean>,
) {
  for (let attempt = 0; attempt < 10; attempt++) {
    const result = await read().catch(async (error: unknown) => {
      if (error instanceof InterruptedCallError) {
        const restarted = await recover();

        if (restarted) {
          return null;
        }
      }

      throw error;
    });

    if (result !== null) {
      return result;
    }
  }

  throw new Error('No stable observation');
}
