import type { Ask, Consent } from '@vers/ledger-contract';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { Question } from './ask-dialog';

interface QuestionState {
  // what the player is asked now, or null
  readonly question: Question | null;
  readonly askPlayer: (ask: Ask) => Promise<Consent | null>;
}

// Holds the one question that a page asks at a time. A player who leaves the page doesn't agree.
export function useQuestion(): QuestionState {
  const [question, setQuestion] = useState<Question | null>(null);

  // settles the question that is open, and null once the page is gone
  const cancel = useRef<(() => void) | null>(null);

  useEffect(() => {
    cancel.current = () => {};

    return () => {
      cancel.current?.();
      cancel.current = null;
    };
  }, []);

  const askPlayer = useCallback((ask: Ask) => {
    if (cancel.current === null) {
      return Promise.resolve(null);
    }

    cancel.current();

    return new Promise<Consent | null>((resolve) => {
      cancel.current = () => {
        resolve(null);
      };

      setQuestion({
        ask,
        settle: (yes) => {
          setQuestion(null);
          resolve(yes);
        },
      });
    });
  }, []);

  return { question, askPlayer };
}
