import { useState } from 'react';
import { GENERIC_SUBMIT_ERROR } from './constants';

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
      } catch {
        setFormError(GENERIC_SUBMIT_ERROR);

        return;
      }

      onResult(result);
    } finally {
      setIsPending(false);
    }
  };

  return { formError, isPending, send, setFormError };
}
