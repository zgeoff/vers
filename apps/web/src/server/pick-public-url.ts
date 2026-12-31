import invariant from 'tiny-invariant';

interface PublicURLSettings {
  readonly NODE_ENV: 'development' | 'e2e' | 'production' | 'test';
  readonly PUBLIC_URL?: string | undefined;
}

export function pickPublicURL(settings: Readonly<PublicURLSettings>): string {
  if (settings.PUBLIC_URL !== undefined) {
    return settings.PUBLIC_URL;
  }

  invariant(
    settings.NODE_ENV !== 'production',
    'set PUBLIC_URL to the address players open the site at',
  );

  return 'http://localhost:3000';
}
