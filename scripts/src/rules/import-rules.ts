// A compiled program has no folder that it could import a new file from, so the source is the
// address. The game's page refuses such an address, and imports the source its own way.
export async function importRules(source: string): Promise<unknown> {
  const encoded = Buffer.from(source).toString('base64');

  const rules: unknown = await import(`data:text/javascript;base64,${encoded}`);

  return rules;
}
