import { expect, test } from 'bun:test';
import { setOpenDraft } from './set-open-draft';
import { setPublished } from './set-published';
import { useWorkshopStore } from './use-workshop-store';

test('it starts the open draft from the version that it became', () => {
  setOpenDraft('first', { contentVersion: '1', life: 5 });
  setPublished('first', { contentVersion: '1', life: 5 }, '2');

  const state = useWorkshopStore.getState();

  expect([state.content, state.savedContent]).toStrictEqual([
    { contentVersion: '2', life: 5 },
    { contentVersion: '2', life: 5 },
  ]);
});

test('it leaves a draft alone that opened while another one was published', () => {
  setOpenDraft('second', { contentVersion: '1', life: 9 });
  setPublished('first', { contentVersion: '1', life: 5 }, '2');

  const state = useWorkshopStore.getState();

  expect([state.content, state.savedContent]).toStrictEqual([
    { contentVersion: '1', life: 9 },
    { contentVersion: '1', life: 9 },
  ]);
});
