export async function runCommand(cmd: Array<string>, timeoutMs = 120_000) {
  const detached = process.platform !== 'win32';
  const child = Bun.spawn(cmd, { detached, stdout: 'pipe', stderr: 'inherit' });
  const timeout = Promise.withResolvers<never>();

  const deadline = setTimeout(() => {
    timeout.reject(new Error(`Runtime timed out: ${cmd[0]}`));

    if (!detached) {
      child.kill('SIGKILL');

      return;
    }

    // The command's own process group includes children that inherited its output pipe.
    try {
      process.kill(-child.pid, 'SIGKILL');
    } catch (error) {
      if (!(error instanceof Error && 'code' in error && error.code === 'ESRCH')) {
        throw error;
      }
    }
  }, timeoutMs);

  try {
    const [text, code] = await Promise.race([
      Promise.all([new Response(child.stdout).text(), child.exited]),
      timeout.promise,
    ]);

    if (code !== 0) {
      throw new Error(`Runtime failed: ${cmd[0]}`);
    }

    return text;
  } finally {
    clearTimeout(deadline);
  }
}
