export async function verifyFileHash(path: string, expected: string): Promise<void> {
  const bytes = await Bun.file(path).arrayBuffer();

  const actual = new Bun.CryptoHasher('sha256').update(bytes).digest('hex');

  if (actual !== expected) {
    throw new Error(`SHA-256 mismatch for ${path}. Got ${actual}, expected ${expected}`);
  }
}
