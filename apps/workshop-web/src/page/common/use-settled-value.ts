import { useEffect, useState } from 'react';

const SETTLE_MS = 200;

// Follows a value once it stops changing, so typing "120" plays no fights at 1 and at 12.
export function useSettledValue<Value>(value: Value): Value {
  const [settled, setSettled] = useState(value);

  useEffect(() => {
    const timer = setTimeout(() => {
      setSettled(value);
    }, SETTLE_MS);

    return () => {
      clearTimeout(timer);
    };
  }, [value]);

  return settled;
}
