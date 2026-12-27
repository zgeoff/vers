export function startWatchdog(timeoutMs = 10_000) {
  const watch = new Worker(new URL('watch.ts', import.meta.url).href);

  watch.postMessage({ timeoutMs, pid: process.pid });

  const beat = setInterval(
    () => {
      watch.postMessage(null);
    },
    Math.max(10, timeoutMs / 5),
  );

  return () => {
    clearInterval(beat);

    watch.terminate();
  };
}
