const result = await Bun.build({
  entrypoints: ['src/browser/store-trial.ts'],
  naming: '[name].[ext]',
  outdir: 'dist',
  target: 'browser',
});

if (!result.success) {
  throw new AggregateError(result.logs, 'Device store trial build failed');
}
