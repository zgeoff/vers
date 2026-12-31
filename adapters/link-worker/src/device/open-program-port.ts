import { createLinePort } from './create-line-port';
import type { LinePort } from './create-line-port';
import { formatHello } from './format-hello';

// The page's port to the program beside its window. The program may still be writing to the page
// that this one replaced, so this one takes nothing until the program has answered its hello.
export function openProgramPort(writeLine: (line: string) => void): LinePort {
  const hello = formatHello(crypto.randomUUID());
  const port = createLinePort(writeLine);
  let isAnswered = false;

  writeLine(hello);

  return {
    ...port,
    receive: (line) => {
      if (isAnswered) {
        port.receive(line);
      } else {
        isAnswered = line === hello;
      }
    },
  };
}
