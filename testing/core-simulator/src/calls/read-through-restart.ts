// Reads again once a service that ended before its answer is back.
export async function readThroughRestart<Value>(
  read: () => Promise<Value>,
  recover: () => Promise<boolean>,
): Promise<Value> {
  try {
    return await read();
  } catch (error) {
    const restarted = await recover();

    if (!restarted) {
      throw error;
    }
  }

  return readThroughRestart(read, recover);
}
