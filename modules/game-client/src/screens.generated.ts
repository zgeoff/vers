import { screen as quests } from './quests';
import { screen as shop } from './shop';
import { screen as trading } from './trading';

export const screens = { quests, shop, trading } as const;
export const onlineScreens = ['trading'] as const;
