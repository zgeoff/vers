import type { GameCalls } from '@vers/play';
import { createServiceRoutes } from '@vers/service-http';
import { createServicesRouter } from './create-services-router';

const callers = {
  submit: ['features'],
  readHold: ['features'],
  listHolds: ['features'],
  readItems: ['features'],
  readAccount: ['features'],
  listGear: ['features'],
  readCompletion: ['features'],
  readReports: ['features'],
  readAccountID: ['accounts', 'features'],
} as const;

export function createGameRoutes(calls: Pick<GameCalls, 'players' | 'services'>) {
  const services = createServiceRoutes(createServicesRouter(calls.services), callers);

  return { ...services, players: calls.players };
}
