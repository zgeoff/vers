import { useMutation } from '@tanstack/react-query';

interface SitePage {
  readonly open: () => void;

  // null unless the last press got no answer from the site
  readonly failure: string | null;
}

// A page that only the site can give. With no connection the player stays where they are, because
// the browser would show its own error page in place of the game.
export function useSitePage(openPage: () => Promise<boolean>): SitePage {
  const press = useMutation({ networkMode: 'always', mutationFn: openPage });

  return {
    open: () => {
      press.mutate();
    },
    failure:
      press.isError || press.data === false
        ? 'This needs a connection. Try again once you are online.'
        : null,
  };
}
