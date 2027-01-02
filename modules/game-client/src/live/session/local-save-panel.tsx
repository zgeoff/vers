import { useMutation, useQuery } from '@tanstack/react-query';
import { Button, Dialog, StatusButton, Text } from '@vers/design-system';
import type { SaveLoad } from '@vers/device-contract';
import { useRef, useState } from 'react';
import { match } from 'ts-pattern';
import type { LocalSaveFiles } from '../../device/types';
import { useGameParts } from '../../device/use-game-parts';
import { UpdateButton } from './update-button';

interface LocalSavePanelProps {
  readonly save: LocalSaveFiles;
}

// How the player of a completely offline game takes the save to another device, and puts one in
// place of this one.
export function LocalSavePanel(props: LocalSavePanelProps) {
  const parts = useGameParts();
  const picker = useRef<HTMLInputElement>(null);
  const [chosen, setChosen] = useState<File | null>(null);

  const storage = useQuery({
    queryKey: ['readStorage'],
    queryFn: parts.readStorage,
    networkMode: 'always',
    staleTime: Infinity,
  }).data;

  const download = useMutation({ networkMode: 'always', mutationFn: props.save.download });
  const load = useMutation({ networkMode: 'always', mutationFn: props.save.load });
  const hasDownloadFailed = download.isError || download.data === false;

  const downloadStatus = download.isPending
    ? StatusButton.Status.Pending
    : StatusButton.Status.Idle;

  const downloadButton = (
    <StatusButton
      disabled={download.isPending || load.isPending}
      onClick={() => {
        download.mutate();
      }}
      status={downloadStatus}
      type="button"
    >
      {hasDownloadFailed ? 'Retry the download' : 'Download your save'}
    </StatusButton>
  );

  const downloadFailure = hasDownloadFailed && (
    <Text role="alert">The download didn’t finish. Your game is unharmed.</Text>
  );

  const refusal = load.data?.kind === 'refused' ? load.data.why : null;
  const loadFailure = load.isError ? 'cannot-open' : refusal;

  return (
    <>
      <Text>
        Your avatars live on this device alone. Download them to keep a copy, or to play them on
        another device. A fight that is still going on isn’t in the file. An update of the game can
        wipe a save, the downloaded one too.
      </Text>
      {storage !== undefined && storage !== 'kept' && (
        <Text role="note">
          This browser may delete your save when it runs short of space. Keep a download.
        </Text>
      )}
      {chosen === null && (
        <>
          {downloadButton}
          {downloadFailure}
        </>
      )}
      <Button
        disabled={load.isPending}
        onClick={() => {
          picker.current?.click();
        }}
      >
        Load a save
      </Button>
      <input
        ref={picker}
        aria-label="Save file"
        hidden
        type="file"
        onChange={(event) => {
          setChosen(event.currentTarget.files?.[0] ?? null);

          // the same file can be chosen again after a refusal
          event.currentTarget.value = '';
        }}
      />
      {chosen !== null && (
        <Dialog
          closeLabel="Cancel"
          onOpenChange={(open) => {
            // a load that is on its way can't be taken back
            if (!open && !load.isPending) {
              setChosen(null);

              load.reset();
            }
          }}
          open
          title="Replace the save on this device?"
        >
          <Text>
            {chosen.name} takes the place of every offline avatar on this device. They are gone for
            good unless you download them first.
          </Text>
          {downloadButton}
          {downloadFailure}
          {loadFailure !== null && <Text role="alert">{formatLoadFailure(loadFailure)}</Text>}
          {loadFailure === 'newer' && <UpdateButton />}
          <StatusButton
            disabled={load.isPending || download.isPending}
            onClick={() => {
              load.mutate(chosen);
            }}
            status={load.isPending ? StatusButton.Status.Pending : StatusButton.Status.Idle}
            type="button"
          >
            Load this save
          </StatusButton>
        </Dialog>
      )}
    </>
  );
}

function formatLoadFailure(why: Extract<SaveLoad, { kind: 'refused' }>['why']): string {
  const reason = match(why)
    .with('not-a-save', () => 'That file isn’t a vers save.')
    .with('damaged', () => 'That save is damaged. Download it again where it came from.')
    .with('newer', () => 'That save is from a newer version of the game. Update this one first.')
    .with('no-room', () => 'This device has no room for that save.')
    .with('cannot-open', () => 'This device couldn’t open that save. Try again.')
    .exhaustive();

  return `${reason} Nothing was replaced.`;
}
