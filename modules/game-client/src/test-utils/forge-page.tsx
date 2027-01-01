import { oc } from '@orpc/contract';
import { useMutation } from '@tanstack/react-query';
import { z } from 'zod';
import { useFeature, useScreen } from '../feature-host/use-feature';

const contract = {
  melt: oc
    .input(z.object({ yes: z.unknown() }))
    .output(z.looseObject({ kind: z.enum(['done', 'needs-yes']) })),
};

// the page of a feature that no game has, with one button that takes goods from the player
export function ForgePage() {
  const forge = useFeature('forge', contract);
  const screen = useScreen();

  const melt = useMutation({
    networkMode: 'always',
    mutationFn: () => screen.payWithYes('forge', (yes) => forge.melt({ yes })),
  });

  return (
    <>
      <button
        onClick={() => {
          melt.mutate();
        }}
        type="button"
      >
        Melt
      </button>
      <output>{melt.data?.kind}</output>
    </>
  );
}
