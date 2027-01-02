import { expect, test } from 'bun:test';
import { unbuilt } from '@vers/caller';
import { createServiceRoutes } from '@vers/service-http';
import { serviceCallers } from './constants';
import { createServicesRouter } from './create-services-router';

function setupTest() {
  const router = createServicesRouter({
    openLedger: unbuilt,
    openAvatarLedger: unbuilt,
    readCompletion: unbuilt,
    readItemContent: unbuilt,
    readReports: unbuilt,
    readAccountID: unbuilt,
    readAvatarID: unbuilt,
  });

  const routes = createServiceRoutes(router, serviceCallers);

  const send = (call: string, input: unknown) => {
    const request = new Request(`http://game/services/${call}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ json: input }),
    });

    return routes.handleServiceCall(request, { from: 'features' });
  };

  return { send };
}

test.each([
  {
    name: 'a completion with no key',
    call: 'readCompletion',
    input: { feature: 'trial', avatarID: 'a', key: '' },
  },
  {
    name: 'one item in place of a list',
    call: 'readItems',
    input: { feature: 'trial', itemIDs: 'drop' },
  },
  { name: 'a page over 500 reports', call: 'readReports', input: { after: 0, limit: 501 } },
])('it refuses to read $name before it asks the game', async (entry) => {
  const ctx = setupTest();

  const reply = await ctx.send(entry.call, entry.input);

  expect(reply.status).toBe(400);
});
