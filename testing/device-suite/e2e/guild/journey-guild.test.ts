import { expect, onTestFinished, test } from 'bun:test';
import { openScreen } from '../../src/play-page/open-screen';
import { startPlayPage } from '../../src/play-page/start-play-page';

async function setupTest() {
  const ctx = await startPlayPage();

  onTestFinished(ctx.stop);

  // opens the guild screen in a browser of the player's own, with a new avatar
  const openGuild = async (accountID: string, name: string) => {
    const page = await ctx.openDevice({ accountID, canPlayOffline: true });

    await page.getByRole('textbox', { name: 'Name' }).fill(name);
    await page.getByRole('button', { name: 'Create Avatar' }).click();

    // the map opens once the avatar exists, and over any page that opened before it
    await page.getByRole('link', { name: 'Clear the waves' }).waitFor();

    await openScreen(page, 'Guild');

    await page.getByRole('region', { name: 'Create a guild' }).waitFor();

    return page;
  };

  return { ...ctx, openGuild };
}

test('it lets a player invite another, who joins, takes over the lead and sees them go', async () => {
  const ctx = await setupTest();

  // a browser draws the window behind another one too rarely to click in it, so one player acts at a
  // time, in front
  const founder = await ctx.openGuild('simulator', 'Sage');
  const friend = await ctx.openGuild('neighbour', 'Rowan');

  await founder.bringToFront();
  await founder.getByRole('textbox', { name: 'Guild name' }).fill('Iron Oak');
  await founder.getByRole('button', { name: 'Create guild' }).click();
  await founder.getByRole('textbox', { name: 'Avatar name' }).fill('rowan');
  await founder.getByRole('button', { name: 'Invite' }).click();
  await founder.getByText('Invited: Rowan').waitFor();
  await friend.bringToFront();

  // the page asks for the invitations again as it opens
  await friend.reload();
  await friend.getByText('Led by Sage').waitFor();
  await friend.getByRole('button', { name: 'Accept Iron Oak' }).click();
  await friend.getByRole('button', { name: 'Leave guild' }).waitFor();
  await founder.bringToFront();
  await founder.reload();
  await founder.getByRole('button', { name: 'Make Rowan the leader' }).click();
  await founder.getByRole('button', { name: 'Leave guild' }).click();
  await founder.getByRole('region', { name: 'Create a guild' }).waitFor();
  await friend.bringToFront();
  await friend.reload();
  await friend.getByRole('button', { name: 'Disband guild' }).waitFor();

  const guild = friend.getByRole('region', { name: 'Iron Oak' });

  const members = await guild.getByRole('listitem').allTextContents();

  expect(members).toStrictEqual(['RowanLeaderYou']);
  expect(ctx.faults).toStrictEqual([]);
});
