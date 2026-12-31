interface PublicURLSettings {
  readonly NODE_ENV: 'development' | 'e2e' | 'production' | 'test';
  readonly PUBLIC_URL?: string | undefined;
}

// the browser tests and the local stacks run the production build on these
const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(['127.0.0.1', 'localhost']);

export function pickPublicURL(settings: Readonly<PublicURLSettings>): string {
  if (settings.PUBLIC_URL === undefined) {
    if (settings.NODE_ENV === 'production') {
      throw new Error('Set PUBLIC_URL to the address players open the site at.');
    }

    return 'http://localhost:3000';
  }

  const url = new URL(settings.PUBLIC_URL);

  if (url.protocol !== 'https:' && !LOOPBACK_HOSTS.has(url.hostname)) {
    throw new Error('Set PUBLIC_URL to an https address: emailed links carry reset tokens.');
  }

  return settings.PUBLIC_URL;
}
