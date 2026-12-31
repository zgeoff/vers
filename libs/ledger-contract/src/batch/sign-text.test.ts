import { expect, test } from 'bun:test';
import assert from 'node:assert/strict';
import { signText } from './sign-text';

test('it signs the UTF-8 bytes of the text, as base64url with no padding', async () => {
  const keys = await crypto.subtle.generateKey('Ed25519', true, ['sign', 'verify']);

  assert.ok('privateKey' in keys);

  const signature = await signText('a yes for 5 €', keys.privateKey);

  const signed = Buffer.from(signature, 'base64url');
  const text = Buffer.from('a yes for 5 €', 'utf8');

  const isValid = await crypto.subtle.verify('Ed25519', keys.publicKey, signed, text);

  expect(isValid).toBeTrue();
  expect(signature).toMatch(/^[\w-]{86}$/u);
});
