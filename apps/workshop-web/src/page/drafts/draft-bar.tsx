import { useQuery } from '@tanstack/react-query';
import { Button, Heading } from '@vers/design-system';
import { css } from '@vers/styled-system/css';
import type { Content } from '@vers/workshop-contract';
import { useEffect, useState } from 'react';
import { match } from 'ts-pattern';
import { api } from '../api';
import { ConfirmDialog } from '../common/confirm-dialog';
import { Problems } from '../common/problems';
import { Select } from '../common/select';
import { setIsPublishing, setOpenDraft, useWorkshopStore } from '../state';
import { hasSameContent } from './has-same-content';
import { SaveAsDialog } from './save-as-dialog';
import { useDrafts } from './use-drafts';

const bar = css({
  alignItems: 'center',
  backgroundColor: 'bg.panel',
  borderColor: 'border',
  borderWidth: '[1px]',
  display: 'flex',
  flexWrap: 'wrap',
  gap: '3',
  paddingX: '5',
  paddingY: '3',
});

const header = css({ position: 'sticky', top: '0', zIndex: '[10]' });
const status = css({ color: 'text.muted', flexGrow: '1', fontSize: 'sm' });

// a draft's name never holds a space
const LIVE = 'the live numbers';

type Question =
  | { readonly kind: 'save-as' }
  | { readonly kind: 'remove'; readonly name: string }
  | { readonly kind: 'open'; readonly choice: string };

interface Props {
  readonly content: Content;
  readonly live: Content;
  readonly isChanged: boolean;
}

export function DraftBar(props: Props) {
  const drafts = useDrafts();
  const name = useWorkshopStore((state) => state.draftName);
  const saved = useWorkshopStore((state) => state.savedContent);
  const [question, setQuestion] = useState<Question | null>(null);
  const game = useQuery(api.content.status.queryOptions({ input: {}, staleTime: Infinity }));
  const content = props.content;
  const isUnsaved = saved !== null && !hasSameContent(content, saved);

  useWarnBeforeLeaving(isUnsaved);

  const openChoice = (choice: string) => {
    if (choice === LIVE) {
      setOpenDraft(null, props.live);
    } else {
      drafts.open.mutate({ name: choice });
    }
  };

  // a draft that was just removed elsewhere stays in the list until another one opens
  const names =
    name === null || drafts.names.includes(name) ? drafts.names : [name, ...drafts.names];

  return (
    <header className={header}>
      <div className={bar}>
        <Heading className={css({ fontSize: 'xl!', marginBottom: '0!' })} level={1}>
          vers workshop
        </Heading>
        <Select
          label="Open a draft"
          onChange={(choice) => {
            if (isUnsaved) {
              setQuestion({ kind: 'open', choice });
            } else {
              openChoice(choice);
            }
          }}
          options={[
            { value: LIVE, label: 'Live numbers' },
            ...names.map((draft) => ({ value: draft, label: draft })),
          ]}
          value={name ?? LIVE}
        />
        <output className={status}>
          Live version {String(props.live['contentVersion'])}
          {game.data && ` in ${game.data.game}`}
          {formatDraftState(name, isUnsaved)}
        </output>
        {name !== null && (
          <>
            <Button
              disabled={!isUnsaved || drafts.save.isPending}
              onClick={() => {
                drafts.save.mutate({ name, content });
              }}
              size="sm"
              type="button"
            >
              Save
            </Button>
            <Button
              onClick={() => {
                setQuestion({ kind: 'remove', name });
              }}
              size="sm"
              type="button"
            >
              Delete
            </Button>
          </>
        )}
        <Button
          onClick={() => {
            setQuestion({ kind: 'save-as' });
          }}
          size="sm"
          type="button"
        >
          Save as…
        </Button>
        <Button
          disabled={!props.isChanged}
          onClick={() => {
            setIsPublishing(true);
          }}
          size="sm"
          title={props.isChanged ? undefined : 'The draft holds the live numbers'}
          type="button"
        >
          Publish…
        </Button>
      </div>
      <Problems error={drafts.error} />
      {question &&
        match(question)
          .with({ kind: 'save-as' }, () => (
            <SaveAsDialog
              names={drafts.names}
              onClose={() => {
                setQuestion(null);
              }}
              onSave={(draft) => {
                drafts.save.mutate({ name: draft, content });
              }}
            />
          ))
          .with({ kind: 'remove' }, (asked) => (
            <ConfirmDialog
              action={`Delete ${asked.name}`}
              onClose={() => {
                setQuestion(null);
              }}
              onConfirm={() => {
                drafts.remove.mutate(
                  { name: asked.name },
                  {
                    onSuccess: () => {
                      // another draft may have opened while this one went
                      if (useWorkshopStore.getState().draftName === asked.name) {
                        setOpenDraft(null, props.live);
                      }
                    },
                  },
                );
              }}
              text="The draft's file goes from this computer. The live numbers stay as they are."
              title="Delete this draft?"
            />
          ))
          .with({ kind: 'open' }, (asked) => (
            <ConfirmDialog
              action="Drop the changes"
              onClose={() => {
                setQuestion(null);
              }}
              onConfirm={() => {
                openChoice(asked.choice);
              }}
              text="You changed numbers since you last saved."
              title="Drop unsaved changes?"
            />
          ))
          .exhaustive()}
    </header>
  );
}

function useWarnBeforeLeaving(isUnsaved: boolean) {
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      event.preventDefault();
    };

    if (isUnsaved) {
      globalThis.addEventListener('beforeunload', warn);
    }

    return () => {
      globalThis.removeEventListener('beforeunload', warn);
    };
  }, [isUnsaved]);
}

function formatDraftState(name: string | null, isUnsaved: boolean) {
  if (isUnsaved) {
    return ' · Unsaved changes';
  }

  return name === null ? '' : ' · Saved';
}
