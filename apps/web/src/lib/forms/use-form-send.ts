import { useState } from 'react';
import { pickSubmitError } from './pick-submit-error';

export function useFormSend() {
  const [formError, setFormError] = useState<string | null>(null);
  const [isPending, setIsPending] = useState(false);

  const send = async <Result>(
    call: () => Promise<Result>,
    onResult: (result: Result) => void,
  ): Promise<void> => {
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
  };

  return { formError, isPending, send, setFormError };
}
