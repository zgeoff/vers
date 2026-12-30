let timer: ReturnType<typeof setTimeout> | undefined;
let settings: { timeoutMs: number; pid: number };

addEventListener('message', handleMessage);

function handleMessage(event: MessageEvent<typeof settings | null>) {
  if (event.data) {
    settings = event.data;
  }

  clearTimeout(timer);

  timer = setTimeout(() => {
    process.kill(settings.pid, 'SIGKILL');
  }, settings.timeoutMs);
}
