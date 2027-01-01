export function createReplies() {
  let lost = 0;
  let delays = 0;
  let next: 'lose-reply' | 'delay-reply' | undefined;
  let held: PromiseWithResolvers<void> | undefined;
  let paused = Promise.withResolvers<null>();

  return {
    armReply: (fault: 'lose-reply' | 'delay-reply') => {
      next = fault;
    },
    disarmDelay: () => {
      if (next === 'delay-reply') {
        next = undefined;
      }
    },
    delayed: () => held !== undefined,
    waitForDelay: () => paused.promise,
    releaseReply: () => {
      held?.resolve();
      held = undefined;
      paused = Promise.withResolvers<null>();
    },
    lostReplies: () => lost,
    delays: () => delays,
    async answer<T>(value: T) {
      if (!held && next === 'lose-reply') {
        next = undefined;
        lost++;

        return { kind: 'no-answer' as const };
      }

      if (!held && next === 'delay-reply') {
        next = undefined;
        delays++;
        held = Promise.withResolvers<void>();

        paused.resolve(null);

        await held.promise;
      }

      return { kind: 'answered' as const, value };
    },
  };
}
