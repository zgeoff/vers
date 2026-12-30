import { expect, onTestFinished, test } from 'bun:test';
import { sendPortMessage } from './send-port-message';

test('it sends the message and gives the first reply', async () => {
  const channel = new MessageChannel();

  onTestFinished(() => {
    channel.port1.close();
    channel.port2.close();
  });

  channel.port2.addEventListener('message', (event: MessageEvent<unknown>) => {
    channel.port2.postMessage({ got: event.data });
    channel.port2.postMessage('second');
  });

  channel.port2.start();

  const reply = await sendPortMessage(channel.port1, 'hello');

  expect(reply).toStrictEqual({ got: 'hello' });
});
