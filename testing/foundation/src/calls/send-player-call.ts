import assert from 'node:assert/strict';

interface Target {
  readonly url: string;
  readonly token: string;
}

// sends the call as it is, with no check of its own, so a test can send what the client refuses
export async function sendPlayerCall(
  target: Target,
  name: string,
  input?: unknown,
  status = 200,
): Promise<unknown> {
  const response = await fetch(new URL(`/players/${name}`, target.url), {
    method: 'POST',
    headers: { authorization: `Bearer ${target.token}`, 'content-type': 'application/json' },
    body: JSON.stringify({ json: input }),
    redirect: 'error',
    signal: AbortSignal.timeout(3000),
  });

  assert.equal(response.status, status, name);

  const body: unknown = await response.json();

  return typeof body === 'object' && body && 'json' in body ? body.json : undefined;
}
