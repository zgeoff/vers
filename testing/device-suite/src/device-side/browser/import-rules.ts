// The worker's policy lets it import a blob, and refuses eval and every other site.
export async function importRules(source: string): Promise<unknown> {
  const url = URL.createObjectURL(new Blob([source], { type: 'text/javascript' }));

  try {
    const rules: unknown = await import(url);

    return rules;
  } finally {
    URL.revokeObjectURL(url);
  }
}
