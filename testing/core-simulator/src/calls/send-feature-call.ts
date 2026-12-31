import { isFenced } from '../create-network.ts';
import { InterruptedCallError } from './interrupted-call-error.ts';

interface Peer {
  readonly origin: string;
  readonly send: (request: Request) => Promise<Response>;
  readonly appNumber: number;
  readonly token: string;
}

export async function sendFeatureCall(peer: Peer, input: object): Promise<unknown> {
  const request = new Request(new URL('/players/call', peer.origin).href, {
    method: 'POST',
    headers: {
      authorization: `Bearer ${peer.token}`,
      'content-type': 'application/json',
      'x-vers-app': String(peer.appNumber),
    },
    body: JSON.stringify([input]),
    redirect: 'error',
  });

  const response = await peer.send(request);

  if (response.status !== 200) {
    const message = `call ${response.status}`;

    throw isFenced(response) ? new InterruptedCallError(message) : new Error(message);
  }

  return response.json();
}
