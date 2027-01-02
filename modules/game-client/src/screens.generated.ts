import { screen as guild } from './guild';
import { screen as quests } from './quests';
import { screen as shop } from './shop';
import { screen as trading } from './trading';

export const screens = { guild, quests, shop, trading } as const;
export const onlineScreens = ['guild', 'trading'] as const;
