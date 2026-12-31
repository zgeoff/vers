import { contentContract } from './content/content-contract';
import { draftContract } from './content/draft-contract';
import { fightContract } from './fights/fight-contract';

export const contract = {
  fight: fightContract,
  draft: draftContract,
  content: contentContract,
};
