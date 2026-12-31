import { useQuery } from '@tanstack/react-query';
import { css } from '@vers/styled-system/css';
import { api } from './api';
import { Note } from './common/note';
import { Problems } from './common/problems';
import { useOpenLive } from './drafts/use-open-live';
import { useWorkshopStore } from './state';
import { Workbench } from './workbench';

const page = css({
  display: 'flex',
  flexDirection: 'column',
  gap: '5',
  marginX: 'auto',
  maxWidth: '[1600px]',
  minHeight: 'screen',
  padding: '5',
});

export function App() {
  const live = useQuery(api.content.pull.queryOptions({ input: {} }));
  const content = useWorkshopStore((state) => state.content);

  useOpenLive(live.data);

  return (
    <main className={page}>
      <Problems error={live.error} />
      {live.data && content && <Workbench content={content} live={live.data} />}
      {!content && !live.error && <Note>Opening the workshop…</Note>}
    </main>
  );
}
