export async function readFailure(attempt: Promise<unknown>): Promise<string | null> {
  try {
    await attempt;

    return null;
  } catch (error) {
    return error instanceof Error ? error.name : String(error);
  }
}
