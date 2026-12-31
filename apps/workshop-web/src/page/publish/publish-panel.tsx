import { skipToken, useQuery } from '@tanstack/react-query';
import { Button } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { Content } from '@vers/workshop-contract';
import { api } from '../api';
import { formatPlace } from '../common/format-place';
import { Note } from '../common/note';
import { Panel } from '../common/panel';
import { Problems } from '../common/problems';
import { setContentVersion, setIsPublishing } from '../state';
import { ChangesList } from './changes-list';
import { CheckTable } from './check-table';
import { usePublish } from './use-publish';

const failures = css({ color: 'text.danger', fontSize: 'sm' });
const done = css({ color: 'text.heading', fontWeight: 'semibold' });
const row = css({ display: 'flex', flexWrap: 'wrap', gap: '3' });

interface Props {
  readonly content: Content;
  readonly live: Content;
  readonly isChanged: boolean;
}

export function PublishPanel(props: Props) {
  const publishing = usePublish();
  const publish = publishing.publish;
  const content = props.content;
  const live = props.live;
  const isChanged = props.isChanged;
  const isStale = content['contentVersion'] !== live['contentVersion'];

  const checked = useQuery(
    api.content.check.queryOptions({
      input: isChanged && !isStale ? { content } : skipToken,
      staleTime: Number.POSITIVE_INFINITY,
      gcTime: 0,
    }),
  );

  const answer = checked.data;

  return (
    <Panel
      actions={
        <Button
          onClick={() => {
            setIsPublishing(false);
          }}
          size="sm"
          type="button"
        >
          Close
        </Button>
      }
      title="Publish"
    >
      <Problems error={checked.error ?? publishing.error} />
      {publish.data && !isChanged && (
        <output className={done}>
          Version {publish.data.version} is live. Fights that start now use it, and an open fight
          keeps the numbers it began with.
        </output>
      )}
      {!publish.data && !isChanged && <Note>The draft holds the live numbers.</Note>}
      {isChanged && <ChangesList draft={content} live={live} />}
      {isChanged && isStale && (
        <>
          <Note>
            These numbers started from version {String(content['contentVersion'])}, and version{' '}
            {String(live['contentVersion'])} is live now. The list above holds every difference
            between them. Reset a number under Numbers to take what is live.
          </Note>
          <div className={row}>
            <Button
              onClick={() => {
                setContentVersion(String(live['contentVersion']));
              }}
              type="button"
            >
              Keep these on top of version {String(live['contentVersion'])}
            </Button>
          </div>
        </>
      )}
      {checked.isFetching && <Note>Playing every activity against every pool…</Note>}
      {isChanged && !isStale && answer && (
        <>
          <CheckTable places={answer.places} />
          {answer.failures.length > 0 && (
            <ul aria-label="Failures" className={failures}>
              {answer.failures.map((failure) => {
                const place = failure.where ? `${formatPlace(failure.where)}: ` : '';

                return <li key={`${place}${failure.reason}`}>{`${place}${failure.reason}`}</li>;
              })}
            </ul>
          )}
          {!answer.isLive && (
            <Note>
              This checkout’s rules are not the ones that players have. Publishing checks the
              numbers again on theirs.
            </Note>
          )}
          <Note>
            This publishes to the game on this computer. The live game takes no content from the
            workshop yet.
          </Note>
          <div className={row}>
            <Button
              disabled={(answer.isLive && answer.failures.length > 0) || publish.isPending}
              onClick={() => {
                publish.mutate({ content });
              }}
              type="button"
            >
              {publish.isPending ? 'Publishing…' : 'Publish these numbers'}
            </Button>
          </div>
        </>
      )}
    </Panel>
  );
}
