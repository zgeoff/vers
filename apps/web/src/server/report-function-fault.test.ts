import { expect, mock, test } from 'bun:test';
import { reportFunctionFault } from './report-function-fault';

test('it logs the fault at error level, and reports it', () => {
  const lines: Array<{ fields: Record<string, unknown>; message: string }> = [];
  const reportError = mock<(error: unknown) => void>();

  const error = new Error('Service Unavailable');

  const logger = {
    error: (message: string, fields: Record<string, unknown>) => {
      lines.push({ fields, message });
    },
  };

  reportFunctionFault(error, logger, reportError);

  expect(lines).toStrictEqual([{ fields: { error }, message: 'server function failed' }]);
  expect(reportError).toHaveBeenCalledExactlyOnceWith(error);
});
