// Puts the type of an account's time in place of its value, which grows with the real clock.
export function maskTimeLeft(answer: unknown): unknown {
  const text = JSON.stringify(answer, (key, value: unknown) =>
    key === 'timeLeftMs' ? typeof value : value,
  );

  return JSON.parse(text);
}
