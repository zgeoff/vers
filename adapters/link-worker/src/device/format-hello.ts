// The first line that a page sends. No line of a port starts with this brace.
export function formatHello(pageID: string): string {
  return JSON.stringify({ page: pageID });
}
