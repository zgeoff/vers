import { Heading, Text } from '@vers/design-system';
import { css } from '@vers/styled-system/css';

// the files of the newest release, each under a name that stays the same
const DOWNLOADS = 'https://github.com/zgeoff/vers/releases/latest/download';

const section = css({
  alignItems: 'center',
  display: 'flex',
  flexDirection: 'column',
  gap: '2',
  marginTop: '4',
  textAlign: 'center',
});

const links = css({ display: 'flex', flexWrap: 'wrap', gap: '4', justifyContent: 'center' });

export function OfflinePlay() {
  return (
    <section className={section}>
      <Heading level={2}>Play completely offline</Heading>
      <Text>
        You need no account and no connection. Play in your browser, or get the desktop app.
      </Text>
      <nav aria-label="Play completely offline" className={links}>
        <a href="/play">Play in your browser</a>
        <a href={`${DOWNLOADS}/vers-windows.zip`}>Download for Windows</a>
        <a href={`${DOWNLOADS}/vers-linux.tar.gz`}>Download for Linux</a>
      </nav>
    </section>
  );
}
