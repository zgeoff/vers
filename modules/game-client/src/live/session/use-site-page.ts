import { useMutation } from '@tanstack/react-query';

interface SitePage {
  readonly isOpening: boolean;
  readonly open: () => void;

  // null unless the last press got no answer from the site
  readonly failure: string | null;
}

// A page of the site outside the game. With no connection the player stays where they are, because
// the browser would show its own error page in place of the game.
export function useSitePage(openPage: () => Promise<boolean>): SitePage {
  const press = useMutation({ networkMode: 'always', mutationFn: openPage });

  return {
    isOpening: press.isPending,
    open: () => {
      press.mutate();
    },
    failure:
      press.isError || press.data === false
        ? 'This needs a connection. Try again once you are online.'
        : null,
  };
}
