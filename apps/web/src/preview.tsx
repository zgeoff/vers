import { Button, Text } from '@vers/design-system';
import { useEffect, useState } from 'react';
import { FightView } from './features/avatars/fight-view';
import { recordPreviewFailure } from './fight/record-preview-failure';
import type { FightFrame } from './fight/types';
import { mountPreview } from './mount-preview';
import { Engagement } from './shared/engagement';

const label = 'Fight 14 · Sample · No progress saved or rewards earned';
const column = 'preview-column';

function Sample() {
  const [run, setRun] = useState(0);

  const handleRetry = () => {
    setRun(run + 1);
  };

  return <Run key={run} onRetry={handleRetry} />;
}

function Run(props: Readonly<{ onRetry: () => void }>) {
  const [frame, setFrame] = useState<FightFrame | null>();

  useEffect(() => {
    const controller = new AbortController();

    const options = { signal: controller.signal };
    let worker: Worker;

    try {
      worker = new Worker('/worker.js', { type: 'module' });
    } catch {
      recordPreviewFailure();

      queueMicrotask(() => {
        if (!controller.signal.aborted) {
          setFrame(null);
        }
      });

      return () => {
        controller.abort();
      };
    }

    const stop = () => {
      if (!controller.signal.aborted) {
        controller.abort();
        worker.terminate();
      }
    };

    const fail = () => {
      recordPreviewFailure();
      stop();
      setFrame(null);
    };

    worker.addEventListener('error', fail, options);
    worker.addEventListener('messageerror', fail, options);

    worker.addEventListener(
      'message',
      (event: MessageEvent<FightFrame | null>) => {
        if (!event.data) {
          fail();

          return;
        }

        setFrame(event.data);

        if (event.data.end !== 'running') {
          stop();
        }
      },
      options,
    );

    return stop;
  }, []);

  return (
    <div className={column}>
      <Engagement>
        <Text>{label}</Text>
        {frame === undefined && <Text>Entering the woods…</Text>}
        {frame === null && <p role="alert">Fight could not load. Reload to try again.</p>}
        {frame && <FightView frame={frame} />}
        {frame && frame.end !== 'running' ? (
          <Button onClick={props.onRetry}>Fight again</Button>
        ) : null}
      </Engagement>
    </div>
  );
}

mountPreview(Sample, label);
