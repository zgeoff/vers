const units = [
  { ending: ' milli', unit: ' (thousandths)' },
  { ending: ' ms', unit: ' (ms)' },
];

// Turns a field's name in the content into words, such as "Damage (thousandths)" for damageMilli.
export function formatName(name: string): string {
  const words = name
    .replaceAll(/[-_]/gu, ' ')
    .replaceAll(/(?<=[a-z])(?=[A-Z])/gu, ' ')
    .split(' ')
    .map((word) => (word === word.toUpperCase() ? word : word.toLowerCase()))
    .join(' ');

  const sentence = `${words.slice(0, 1).toUpperCase()}${words.slice(1)}`;
  const unit = units.find((entry) => sentence.endsWith(entry.ending));

  return unit ? `${sentence.slice(0, -unit.ending.length)}${unit.unit}` : sentence;
}
