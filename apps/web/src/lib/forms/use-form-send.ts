import { createBackgroundWork } from '@zgeoff/std';
import { useState } from 'react';
import { pickSubmitError } from './pick-submit-error';

const background = createBackgroundWork({
  onError: (error) => {
    reportError(error);
  },
});

export function useFormSend() {
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const send = <Result>(call: () => Promise<Result>, onResult: (result: Result) => void): void => {
    background.run('send a form', async () => {
      setIsPending(true);
      setFormError(null);

      try {
        let result: Result;

        try {
          result = await call();
        } catch (error) {
          setFormError(pickSubmitError(error));

          return;
        }

        onResult(result);
      } finally {
        setIsPending(false);
      }
    });
  };

  return { formError, isPending, send, setFormError };
}
