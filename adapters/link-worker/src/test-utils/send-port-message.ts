export function sendPortMessage(port: MessagePort, message: unknown) {
  const reply = Promise.withResolvers<unknown>();

  port.addEventListener(
    'message',
    (event: MessageEvent<unknown>) => {
      reply.resolve(event.data);
    },
    { once: true },
  );

  port.start();
  port.postMessage(message);

  return reply.promise;
}
