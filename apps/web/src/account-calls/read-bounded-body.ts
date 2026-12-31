// a client can leave its length out or lie about it, so the count of the bytes that arrive decides
export async function readBoundedBody(request: Request, maxBytes: number): Promise<string | null> {
  if (Number(request.headers.get('content-length') ?? 0) > maxBytes) {
    return null;
  }

  if (request.body === null) {
    return '';
  }

  const decoder = new TextDecoder();

  let length = 0;
  let text = '';

  for await (const chunk of request.body) {
    length += chunk.byteLength;

    if (length > maxBytes) {
      return null;
    }

    text += decoder.decode(chunk, { stream: true });
  }

  return text + decoder.decode();
}
