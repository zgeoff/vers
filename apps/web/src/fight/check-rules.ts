export async function checkRules(bytes: Uint8Array<ArrayBuffer>, expected: string) {
  const digest = await crypto.subtle.digest('SHA-256', bytes);

  const actual = Array.from(new Uint8Array(digest), (byte) =>
    byte.toString(16).padStart(2, '0'),
  ).join('');

  if (actual !== expected) {
    throw new Error('Rules hash mismatch');
  }
}
