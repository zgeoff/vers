import type { Report } from '@vers/report';

export function checkReportFigures(figures: Report['figures']) {
  if (figures.length > 199) {
    return 'too-many-figures';
  }

  if (figures.some((figure) => figure.name === 'play/xp')) {
    return 'reserved-xp';
  }

  if (figures.some((figure) => !Number.isSafeInteger(figure.amount) || figure.amount < 0)) {
    return 'invalid-amount';
  }

  return null;
}
