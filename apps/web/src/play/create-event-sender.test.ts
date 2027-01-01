import { expect, mock, test } from 'bun:test';
import { createEventSender } from './create-event-sender';

function setupTest() {
  const post = mock((_path: string, _body: object) => Promise.resolve());

  const readVisit = mock<Parameters<typeof createEventSender>[0]['readVisit']>(() => ({
    website: 'site-1',
    hostname: 'vers.test',
    language: 'en',
    screen: '800x600',
  }));

  return { post, readVisit, send: createEventSender({ post, readVisit }) };
}

test('it sends an event to the web server', async () => {
  const ctx = setupTest();

  await ctx.send({ name: 'node_explored', properties: { nodeID: '0_0' } });

  expect(ctx.post.mock.calls).toStrictEqual([
    ['/api/product-events', { name: 'node_explored', properties: { nodeID: '0_0' } }],
  ]);
});

test('it counts a new avatar with the visits of the site', async () => {
  const ctx = setupTest();

  await ctx.send({ name: 'avatar_created' });

  expect(ctx.post.mock.calls).toStrictEqual([
    [
      '/site/api/send',
      {
        type: 'event',
        payload: {
          website: 'site-1',
          hostname: 'vers.test',
          language: 'en',
          screen: '800x600',
          name: 'avatar-created',
          url: '/play/avatars/create',
          referrer: '',
          title: '',
        },
      },
    ],
  ]);
});

test('it counts a visit to the game as a page view of the site', async () => {
  const ctx = setupTest();

  await ctx.send({ name: 'page_opened', path: '/play/explore', referrer: 'https://blog.test/' });

  expect(ctx.post.mock.calls).toStrictEqual([
    [
      '/site/api/send',
      {
        type: 'event',
        payload: {
          website: 'site-1',
          hostname: 'vers.test',
          language: 'en',
          screen: '800x600',
          url: '/play/explore',
          referrer: 'https://blog.test/',
          title: '',
        },
      },
    ],
  ]);
});

test('it counts no new avatar where no one counts the visits', async () => {
  const ctx = setupTest();

  ctx.readVisit.mockReturnValue(null);

  await ctx.send({ name: 'avatar_created' });

  expect(ctx.post).not.toHaveBeenCalled();
});
