import { startPreview } from '../preview/start-preview';

const origin = new URL(Bun.env['PREVIEW_URL'] ?? 'http://127.0.0.1:8080').origin;

// any other way to start it would open the services of a test to the network
if (
  Bun.env['PREVIEW_CONTAINER'] !== '1' ||
  (origin !== 'http://127.0.0.1:8080' &&
    (Bun.env['PREVIEW_PROJECT'] !== 'preview' || !origin.startsWith('https://')))
) {
  throw new Error('Start the preview with preview/compose.yaml');
}

const preview = await startPreview({
  folder: 'preview/dist',
  hostname: '0.0.0.0',
  port: 8080,
  commit: Bun.env['PREVIEW_COMMIT'] ?? 'local',
  origin,
});

console.log(preview.url.href);

await new Promise<void>((resolve) => {
  process.once('SIGTERM', resolve);
  process.once('SIGINT', resolve);
});

await preview.stop();
