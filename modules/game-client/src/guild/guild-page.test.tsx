import { expect, mock, test } from 'bun:test';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { render, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { DeviceInputs } from '@vers/device-contract';
import type { FeatureAnswer } from '@vers/feature-contract';
import { GamePartsContext } from '../device/game-parts-context';
import { setActiveAvatar } from '../device/state/set-active-avatar';
import { FeatureHost } from '../feature-host/feature-host';
import { buildMockAvatar } from '../test-utils/build-mock-avatar';
import { buildStubParts } from '../test-utils/build-stub-parts';
import { createStubDevice } from '../test-utils/create-stub-device';
import { GuildPage } from './guild-page';

type Call = DeviceInputs['server']['callFeature'];

// what the features service answers to each call by its name, in turn. The last one stays, and
// `never` leaves the call waiting
type Answers = Readonly<Record<string, ReadonlyArray<FeatureAnswer | 'never'>>>;

// the player's avatar is `sage`, and the game knows three names
function setupTest(scripted: Answers) {
  const answers = new Map(Object.entries(scripted).map(([name, listed]) => [name, [...listed]]));

  const callFeature = mock((call: Call) => {
    const listed = answers.get(call.input.name) ?? [];
    const answer = listed.length > 1 ? listed.shift() : listed[0];

    return answer === 'never'
      ? new Promise<never>(() => {})
      : Promise.resolve({
          kind: 'answered' as const,
          value: answer ?? { kind: 'unknown' as const },
        });
  });

  const stub = createStubDevice(buildMockAvatar(), {
    server: {
      callFeature,
      readNames: () =>
        Promise.resolve({
          kind: 'answered',
          value: {
            items: [],
            avatars: [
              { avatarID: 'sage', name: 'Sage' },
              { avatarID: 'rowan', name: 'Rowan' },
              { avatarID: 'fern', name: 'Fern' },
            ],
            crafts: [],
          },
        }),
    },
  });

  setActiveAvatar('sage');

  const queryClient = new QueryClient();

  const page = render(
    <GamePartsContext value={buildStubParts({ device: stub.device })}>
      <QueryClientProvider client={queryClient}>
        <FeatureHost feature={{ name: 'guild', title: 'Guild' }}>
          <GuildPage />
        </FeatureHost>
      </QueryClientProvider>
    </GamePartsContext>,
  );

  const listCalls = (name: string) =>
    callFeature.mock.calls.flatMap(([call]) =>
      call.input.name === name ? [call.input.input] : [],
    );

  // as the page does by itself every ten seconds
  const readAgain = () => queryClient.invalidateQueries();

  return { page, listCalls, readAgain };
}

test('it creates a guild by the name that the player types', async () => {
  const ctx = setupTest({
    readGuild: [
      { kind: 'answered', answer: { guild: null, invitations: [] } },
      {
        kind: 'answered',
        answer: {
          guild: {
            guildID: 'sage/1',
            name: 'Iron Oak',
            leaderID: 'sage',
            memberIDs: ['sage'],
            invitedIDs: [],
          },
          invitations: [],
        },
      },
    ],
    create: [{ kind: 'answered', answer: { kind: 'done' } }],
  });

  const field = await ctx.page.findByRole('textbox', { name: 'Guild name' });

  await userEvent.type(field, ' Iron Oak {Enter}');
  await ctx.page.findByText('You made Iron Oak, and you lead it.');

  const guild = await ctx.page.findByRole('region', { name: 'Iron Oak' });

  expect(within(guild).getByRole('listitem')).toHaveTextContent('SageLeaderYou');
  expect(ctx.listCalls('create')).toStrictEqual([{ name: 'Iron Oak' }]);
});

test('it says what a guild can be called, and sends nothing, when the name is wrong', async () => {
  const ctx = setupTest({
    readGuild: [{ kind: 'answered', answer: { guild: null, invitations: [] } }],
  });

  const field = await ctx.page.findByRole('textbox', { name: 'Guild name' });

  await userEvent.type(field, 'Oak 7{Enter}');
  await ctx.page.findByText('Use 3 to 24 letters and spaces, with one space between words');

  expect(ctx.listCalls('create')).toStrictEqual([]);
});

test('it says who leads the guild that invites the player, and accepts', async () => {
  const ctx = setupTest({
    readGuild: [
      {
        kind: 'answered',
        answer: {
          guild: null,
          invitations: [{ guildID: 'rowan/1', name: 'Iron Oak', leaderID: 'rowan' }],
        },
      },
    ],
    accept: [{ kind: 'answered', answer: { kind: 'done' } }],
  });

  await ctx.page.findByText('Led by Rowan');
  await userEvent.click(ctx.page.getByRole('button', { name: 'Accept Iron Oak' }));
  await ctx.page.findByText('You joined Iron Oak.');

  expect(ctx.listCalls('accept')).toStrictEqual([{ guildID: 'rowan/1' }]);
});

test('it offers only to decline an invitation while the player is in a guild', async () => {
  const ctx = setupTest({
    readGuild: [
      {
        kind: 'answered',
        answer: {
          guild: {
            guildID: 'fern/1',
            name: 'Ash Gate',
            leaderID: 'fern',
            memberIDs: ['fern', 'sage'],
            invitedIDs: [],
          },
          invitations: [{ guildID: 'rowan/1', name: 'Iron Oak', leaderID: 'rowan' }],
        },
      },
    ],
    decline: [{ kind: 'answered', answer: { kind: 'done' } }],
  });

  const button = await ctx.page.findByRole('button', { name: 'Decline Iron Oak' });

  await userEvent.click(button);
  await ctx.page.findByText('You declined the invitation to Iron Oak.');

  expect(ctx.page.queryByRole('button', { name: 'Accept Iron Oak' })).not.toBeInTheDocument();
  expect(ctx.listCalls('decline')).toStrictEqual([{ guildID: 'rowan/1' }]);
});

test('it shows a member who leads, who waits, and a way to leave', async () => {
  const ctx = setupTest({
    readGuild: [
      {
        kind: 'answered',
        answer: {
          guild: {
            guildID: 'rowan/1',
            name: 'Iron Oak',
            leaderID: 'rowan',
            memberIDs: ['rowan', 'sage', 'deleted'],
            invitedIDs: ['fern'],
          },
          invitations: [],
        },
      },
    ],
    leave: [{ kind: 'answered', answer: { kind: 'done' } }],
  });

  const guild = await ctx.page.findByRole('region', { name: 'Iron Oak' });

  expect(
    within(guild)
      .getAllByRole('listitem')
      .map((entry) => entry.textContent),
  ).toStrictEqual(['RowanLeader', 'SageYou', 'Deleted avatar']);

  expect(within(guild).getByText('Invited: Fern')).toBeInTheDocument();
  expect(ctx.page.queryByRole('textbox', { name: 'Avatar name' })).not.toBeInTheDocument();

  await userEvent.click(ctx.page.getByRole('button', { name: 'Leave guild' }));
  await ctx.page.findByText('You left Iron Oak.');

  expect(ctx.listCalls('leave')).toStrictEqual([{ guildID: 'rowan/1' }]);
});

test('it lets the leader invite an avatar, and says when nobody has the name', async () => {
  const ctx = setupTest({
    readGuild: [
      {
        kind: 'answered',
        answer: {
          guild: {
            guildID: 'sage/1',
            name: 'Iron Oak',
            leaderID: 'sage',
            memberIDs: ['sage'],
            invitedIDs: [],
          },
          invitations: [],
        },
      },
    ],
    invite: [{ kind: 'answered', answer: { kind: 'no-such-avatar' } }],
  });

  const field = await ctx.page.findByRole('textbox', { name: 'Avatar name' });

  await userEvent.type(field, 'Nobody{Enter}');
  await ctx.page.findByText('No avatar is called Nobody.');

  expect(ctx.listCalls('invite')).toStrictEqual([{ guildID: 'sage/1', name: 'Nobody' }]);
});

test('it says that an invitation waits, until the avatar has joined', async () => {
  const guild = { guildID: 'sage/1', name: 'Iron Oak', leaderID: 'sage' };

  const ctx = setupTest({
    readGuild: [
      {
        kind: 'answered',
        answer: { guild: { ...guild, memberIDs: ['sage'], invitedIDs: [] }, invitations: [] },
      },
      {
        kind: 'answered',
        answer: { guild: { ...guild, memberIDs: ['sage'], invitedIDs: ['fern'] }, invitations: [] },
      },
      {
        kind: 'answered',
        answer: {
          guild: { ...guild, memberIDs: ['sage', 'fern'], invitedIDs: [] },
          invitations: [],
        },
      },
      { kind: 'unknown' },
    ],
    invite: [{ kind: 'answered', answer: { kind: 'done' } }],
  });

  const field = await ctx.page.findByRole('textbox', { name: 'Avatar name' });

  await userEvent.type(field, 'Fern{Enter}');
  await ctx.page.findByText(/^You invited Fern/u);
  await ctx.readAgain();
  await ctx.page.findByRole('button', { name: 'Make Fern the leader' });
  await ctx.readAgain();
  await ctx.page.findByText(/^The guilds could not be reached/u);

  expect(ctx.page.queryByText(/^You invited Fern/u)).not.toBeInTheDocument();
});

test('it lets the leader hand over the lead', async () => {
  const ctx = setupTest({
    readGuild: [
      {
        kind: 'answered',
        answer: {
          guild: {
            guildID: 'sage/1',
            name: 'Iron Oak',
            leaderID: 'sage',
            memberIDs: ['sage', 'rowan'],
            invitedIDs: [],
          },
          invitations: [],
        },
      },
    ],
    handOver: [{ kind: 'answered', answer: { kind: 'done' } }],
  });

  const button = await ctx.page.findByRole('button', { name: 'Make Rowan the leader' });

  await userEvent.click(button);
  await ctx.page.findByText('Rowan leads the guild now.');

  expect(ctx.page.queryByRole('button', { name: 'Leave guild' })).not.toBeInTheDocument();
  expect(ctx.listCalls('handOver')).toStrictEqual([{ guildID: 'sage/1', avatarID: 'rowan' }]);
});

test('it disbands a guild only once the leader says so again', async () => {
  const ctx = setupTest({
    readGuild: [
      {
        kind: 'answered',
        answer: {
          guild: {
            guildID: 'sage/1',
            name: 'Iron Oak',
            leaderID: 'sage',
            memberIDs: ['sage'],
            invitedIDs: [],
          },
          invitations: [],
        },
      },
    ],
    disband: [{ kind: 'answered', answer: { kind: 'done' } }],
  });

  const button = await ctx.page.findByRole('button', { name: 'Disband guild' });

  await userEvent.click(button);

  const question = await ctx.page.findByRole('dialog', { name: 'Disband Iron Oak?' });

  expect(ctx.listCalls('disband')).toStrictEqual([]);

  await userEvent.click(within(question).getByRole('button', { name: 'Disband' }));
  await ctx.page.findByText('You disbanded Iron Oak.');

  expect(ctx.listCalls('disband')).toStrictEqual([{ guildID: 'sage/1' }]);
});

test('it keeps the name that the player types while an earlier ask waits', async () => {
  const ctx = setupTest({
    readGuild: [
      {
        kind: 'answered',
        answer: {
          guild: {
            guildID: 'sage/1',
            name: 'Iron Oak',
            leaderID: 'sage',
            memberIDs: ['sage'],
            invitedIDs: [],
          },
          invitations: [],
        },
      },
    ],
    invite: ['never'],
  });

  const field = await ctx.page.findByRole('textbox', { name: 'Avatar name' });

  await userEvent.type(field, 'Rowan{Enter}');
  await ctx.page.findByText('Asking the guild…');

  // user-event misses that a form reset empties its field
  await userEvent.clear(field);
  await userEvent.type(field, 'Fern{Enter}');

  expect(field).toHaveValue('Fern');
  expect(ctx.listCalls('invite')).toStrictEqual([{ guildID: 'sage/1', name: 'Rowan' }]);
});

test('it says that an ask may have gone through when no answer came', async () => {
  const ctx = setupTest({
    readGuild: [{ kind: 'answered', answer: { guild: null, invitations: [] } }],
  });

  const field = await ctx.page.findByRole('textbox', { name: 'Guild name' });

  await userEvent.type(field, 'Iron Oak{Enter}');

  const said = await ctx.page.findByText(/^No answer came/u);

  expect(said).toHaveTextContent(
    'No answer came, so this may have gone through. Look at the guild below, and try again if it has not.',
  );
});

test('it says that the guilds load again by themselves when they cannot be reached', async () => {
  const ctx = setupTest({});

  const said = await ctx.page.findByText(/^The guilds could not be reached/u);

  expect(said).toHaveTextContent('They load again by themselves.');
});
