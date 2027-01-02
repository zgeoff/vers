interface WorkerStart {
  // of the save to open
  readonly folder: string;
  readonly ports: ReadonlyArray<MessagePort>;
}

// What the program gave this worker as it started: the save's folder, then a message with its ports.
export async function readWorkerStart(): Promise<WorkerStart> {
  const ready = Promise.withResolvers<MessageEvent<unknown>>();

  globalThis.addEventListener('message', ready.resolve, { once: true });

  const message = await ready.promise;

  const [folder] = process.argv.slice(2);

  if (folder === undefined) {
    throw new Error("Missing the save's folder");
  }

  return { folder, ports: message.ports };
}
