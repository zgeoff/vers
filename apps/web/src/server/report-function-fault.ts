interface FaultLoggerSink {
  readonly error: (message: string, properties: Readonly<Record<string, unknown>>) => void;
}

export function reportFunctionFault(
  error: unknown,
  logger: FaultLoggerSink,
  reportError: (error: unknown) => void,
): void {
  logger.error('server function failed', { error });

  reportError(error);
}
