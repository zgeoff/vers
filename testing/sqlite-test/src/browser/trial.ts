import { z } from 'zod';

async function runPage() {
  const id = location.hash ? z.uuid().parse(location.hash.slice(1)) : crypto.randomUUID();

  location.hash = id;

  const status = document.querySelector('[role=status]');
  const controls = document.querySelector('fieldset');
  const results = document.querySelector('textarea');
  const download = document.querySelector<HTMLAnchorElement>('#download');
  const restart = document.querySelector<HTMLButtonElement>('#restart');

  if (!status || !controls || !results || !download || !restart) {
    throw new Error('Missing trial controls');
  }

  const record = (message: string, data: unknown = null) => {
    status.textContent = message;
    results.value += `${JSON.stringify({ id, time: new Date().toISOString(), message, data })}\n`;

    URL.revokeObjectURL(download.href);

    download.href = URL.createObjectURL(
      new Blob([results.value], { type: 'application/x-ndjson' }),
    );

    download.download = `sqlite-${id}.jsonl`;
  };

  record('Waiting for other tab', { url: location.href, browser: navigator.userAgent });

  window.addEventListener('pageshow', (event) => {
    if (event.persisted) {
      location.reload();
    }
  });

  const lifetime = new AbortController();

  const signal = lifetime.signal;
  let activeWorker: Worker | undefined;

  const closed = new Promise<void>((resolve) => {
    window.addEventListener(
      'pagehide',
      () => {
        lifetime.abort();

        controls.disabled = true;
        restart.disabled = true;
        activeWorker?.terminate();
        resolve();
      },
      { once: true },
    );
  });

  await navigator.locks.request('vers-offline-save', async () => {
    if (signal.aborted) {
      return;
    }

    controls.disabled = false;

    record('Ready');

    const run = (action: string) => {
      controls.disabled = true;

      record(`Running ${action}`);

      const path =
        action === 'suite' ? './sqlite-worker.js' : `./trial-worker.js?id=${id}&action=${action}`;

      const worker = new Worker(path, { type: 'module' });

      activeWorker = worker;

      const finish = (message: string, data: unknown) => {
        worker.terminate();

        controls.disabled = false;

        record(message, data);
      };

      worker.addEventListener(
        'error',
        (error) => {
          finish('Failed', error.message);
        },
        { signal },
      );

      worker.addEventListener(
        'message',
        (event: MessageEvent<unknown>) => {
          if (action === 'suite') {
            const message = event.data === 'passed' ? 'Suite passed' : 'Failed';

            finish(message, event.data);
          } else if (action === 'recover') {
            finish('Recovered 100', event.data);
          } else if (action === 'arm') {
            record('Kill now', event.data);

            restart.disabled = false;

            restart.addEventListener(
              'click',
              () => {
                worker.terminate();

                restart.disabled = true;

                run('recover');
              },
              { once: true, signal },
            );
          } else {
            record('Move Safari to the background for 10 minutes', event.data);

            let hiddenAtMs: number | undefined;

            worker.addEventListener(
              'message',
              (reply: MessageEvent<unknown>) => {
                finish('Recovered after background', reply.data);
              },
              { once: true, signal },
            );

            const handleVisibility = () => {
              if (document.hidden) {
                hiddenAtMs = Date.now();

                record('Hidden');
              } else if (hiddenAtMs !== undefined) {
                document.removeEventListener('visibilitychange', handleVisibility);

                const elapsedMs = Date.now() - hiddenAtMs;

                if (elapsedMs < 600_000) {
                  finish('Under 10 minutes', { elapsedMs });

                  return;
                }

                record('Checking after background', { elapsedMs });

                worker.postMessage('verify');
              }
            };

            document.addEventListener('visibilitychange', handleVisibility, { signal });
          }
        },
        { once: true, signal },
      );
    };

    for (const button of controls.querySelectorAll('button')) {
      button.addEventListener(
        'click',
        () => {
          run(button.id);
        },
        { signal },
      );
    }

    await closed;
  });
}

await runPage();
