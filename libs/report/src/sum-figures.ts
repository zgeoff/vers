import type { FigureName } from './names.generated';
import type { Report } from './types';

export function sumFigures(report: Report, name: FigureName, subject: string): number {
  let total = 0;

  for (const figure of report.figures) {
    if (figure.name === name && figure.subject === subject) {
      total += figure.amount;
    }
  }

  return total;
}
