import { resourceFromAttributes } from '@opentelemetry/resources';
import type { Resource } from '@opentelemetry/resources';

interface ReadTelemetryResourceOptions {
  readonly serviceName: string;
}

export function readTelemetryResource(options: ReadTelemetryResourceOptions): Resource {
  const flyImageRef = process.env['FLY_IMAGE_REF'];

  // `bun build` replaces a bare `process.env.NODE_ENV` with the build's own mode
  const environment = globalThis.process.env.NODE_ENV ?? 'development';

  return resourceFromAttributes({
    'deployment.environment.name': environment,
    'service.name': options.serviceName,
    ...(flyImageRef !== undefined && { 'service.version': flyImageRef }),
  });
}
