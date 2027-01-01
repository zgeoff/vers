// Copies a reply into one that calls back once its reader has taken the whole body, for a test that
// waits until the receiver has the reply, however slowly it reads.
export async function createWatchedReply(reply: Response, onRead: () => void): Promise<Response> {
  const body = await reply.bytes();

  let isSent = false;

  const stream = new ReadableStream<Uint8Array>({
    pull(controller) {
      if (isSent) {
        controller.close();

        onRead();

        return;
      }

      isSent = true;

      controller.enqueue(body);
    },
  });

  return new Response(stream, {
    status: reply.status,
    statusText: reply.statusText,
    headers: reply.headers,
  });
}
