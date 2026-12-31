import { RPCHandler } from '@orpc/server/message-port';
import { createFightProcedures } from '@vers/workshop';
import type { Code } from '@vers/workshop';
import invariant from 'tiny-invariant';

// the build writes the commit and the rules' hash here
declare const __CODE__: Code;

const calls = new RPCHandler(createFightProcedures(__CODE__));

globalThis.addEventListener('message', (event: MessageEvent<unknown>) => {
  const [port] = event.ports;

  invariant(port, 'The page sends a port');

  calls.upgrade(port);
  port.start();
});
