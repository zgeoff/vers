// Hands over each whole line of a program's output, until the program ends.
export async function receiveLines(
  output: ReadableStream<Uint8Array>,
  receive: (line: string) => void,
): Promise<void> {
  const decoder = new TextDecoder();

  let rest = '';

  for await (const chunk of output) {
    const lines = (rest + decoder.decode(chunk, { stream: true })).split('\n');

    rest = lines.pop() ?? '';

    for (const line of lines) {
      receive(line);
    }
  }
}
