import { runService } from '../run-service';

// A service whose stop gives up on work that still holds a timer, as an email with no reply does.
await runService('replay', startHeldService, () => Promise.resolve());

function startHeldService() {
  setTimeout(() => {}, 60_000);

  process.stdout.write('started');

  return Promise.resolve({
    url: new URL('http://127.0.0.1'),
    replaced: new Promise<never>(() => {}),
    stop: () => Promise.resolve(),
  });
}
