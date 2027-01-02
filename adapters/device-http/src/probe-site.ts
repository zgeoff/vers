interface SiteRoute {
  // the site's own address, such as https://versidle.com
  readonly site: string;
  readonly send: (request: Request) => Promise<Response>;
}

// how long a button that leads to the site waits before it says that there is no connection
const LIMIT_MS = 8000;

// Whether the site answers at all, whatever it says.
export async function probeSite(route: SiteRoute): Promise<boolean> {
  try {
    await route.send(
      new Request(route.site, {
        method: 'HEAD',
        redirect: 'manual',

        // a browser may have an answer saved, which no site gave now
        cache: 'no-store',
        signal: AbortSignal.timeout(LIMIT_MS),
      }),
    );

    return true;
  } catch {
    return false;
  }
}
