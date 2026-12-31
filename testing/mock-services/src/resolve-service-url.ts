import type { ServiceName } from '@vers/service-auth';

const DEV_PORTS: Readonly<Record<ServiceName, number>> = {
  accounts: 3002,
  activity: 3006,
  avatar: 3005,
  keys: 3008,
  replay: 3009,
};

export function resolveServiceURL(service: ServiceName): string {
  return (
    process.env[`${service.toUpperCase()}_SERVICE_URL`] ?? `http://localhost:${DEV_PORTS[service]}`
  );
}
