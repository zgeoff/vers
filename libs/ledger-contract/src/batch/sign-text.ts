export async function signText(text: string, key: CryptoKey): Promise<string> {
  const signed = await crypto.subtle.sign('Ed25519', key, new TextEncoder().encode(text));

  return new Uint8Array(signed).toBase64({ alphabet: 'base64url', omitPadding: true });
}
