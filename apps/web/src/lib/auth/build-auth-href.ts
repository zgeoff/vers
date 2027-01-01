// The address of a sign-in page, with each parameter that has a value. The pages hand the player's
// return address on to each other this way.
export function buildAuthHref(
  path: string,
  params: Readonly<Record<string, string | undefined>>,
): string {
  const searchParams = new URLSearchParams();

  for (const [name, value] of Object.entries(params)) {
    if (value !== undefined) {
      searchParams.set(name, value);
    }
  }

  const search = searchParams.toString();

  return search === '' ? path : `${path}?${search}`;
}
