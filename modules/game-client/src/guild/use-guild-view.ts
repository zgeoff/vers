import { useQuery } from '@tanstack/react-query';
import { useGameParts } from '../device/use-game-parts';
import { useScreen } from '../feature-host/use-feature';
import { GUILD_KEY } from './constants';
import { readGuildView } from './read-guild-view';
import type { GuildClient, GuildView } from './types';

// other players join, leave and invite while the page is open
const REFRESH_MS = 10_000;

// The guild as the page last read it, which a lost connection leaves as it was. It is null when a
// server gave no answer, and undefined before the first one.
export function useGuildView(
  guild: GuildClient,
  accountID: string | undefined,
): GuildView | null | undefined {
  const server = useGameParts().device.server;
  const screen = useScreen();

  const view = useQuery({
    queryKey: [...GUILD_KEY, screen.avatarID],
    enabled: screen.connected && accountID !== undefined,
    networkMode: 'always',
    retry: false,
    throwOnError: true,
    refetchInterval: REFRESH_MS,
    queryFn: () => (accountID === undefined ? null : readGuildView({ accountID, guild, server })),
  });

  return view.data;
}
