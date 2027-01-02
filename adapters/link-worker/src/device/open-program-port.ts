import { createLinePorts } from './create-line-ports';
import type { LinePorts } from './create-line-ports';
import { formatHello } from './format-hello';

// The page's ports to the program beside its window. The program may still be writing to the page
// that this one replaced, so this one takes nothing until the program has answered its hello.
export function openProgramPort(writeLine: (line: string) => void): LinePorts {
  const hello = formatHello(crypto.randomUUID());
  const ports = createLinePorts(writeLine);
  let isAnswered = false;

  writeLine(hello);

  return {
    ...ports,
    receive: (line) => {
      if (isAnswered) {
        ports.receive(line);
      } else {
        isAnswered = line === hello;
      }
    },
  };
}
