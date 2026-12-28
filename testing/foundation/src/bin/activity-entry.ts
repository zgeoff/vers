import { serveActivity } from './serve-activity';

const origin = new URL(Bun.env['PREVIEW_URL'] ?? 'http://127.0.0.1:8080').origin;

if (
  Bun.env['PREVIEW_CONTAINER'] !== '1' ||
  (origin !== 'http://127.0.0.1:8080' &&
    (Bun.env['PREVIEW_PROJECT'] !== 'preview' || !origin.startsWith('https://')))
) {
  throw new Error('Use the guarded preview composition');
}

await serveActivity({ origin, commit: Bun.env['PREVIEW_COMMIT'] ?? 'local' });
