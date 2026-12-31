import { expect, test } from 'bun:test';
import { setOpenDraft } from './set-open-draft';
import { setSavedDraft } from './set-saved-draft';
import { useWorkshopStore } from './use-workshop-store';

test.each([
  ['takes the name that it was saved under', 'first', 'renamed', { life: 5 }],
  [
    'keeps the name of a draft that opened while another one was saved',
    'other',
    'first',
    { life: 9 },
  ],
])('it %s', (_name, openName, draftName, savedContent) => {
  setOpenDraft('first', { life: 9 });
  setSavedDraft({ openName, name: 'renamed', content: { life: 5 } });

  const state = useWorkshopStore.getState();

  expect([state.draftName, state.content, state.savedContent]).toStrictEqual([
    draftName,
    { life: 9 },
    savedContent,
  ]);
});
