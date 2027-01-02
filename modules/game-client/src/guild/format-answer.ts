import { match } from 'ts-pattern';
import type { GuildAnswerKind, GuildAsk } from './types';

// what the page says after the player asked for something, with what they can do about it
export function formatAnswer(ask: GuildAsk, answer: GuildAnswerKind): string {
  const name = ask.name;

  return match(answer)
    .with('done', () => formatDone(ask))
    .with('in-a-guild', () => 'You are in a guild already. Leave it before you join another.')
    .with('no-such-avatar', () => `No avatar is called ${name}.`)
    .with('already-in', () => `${name} is in the guild already.`)
    .with('not-member', () => `${name} is no longer in the guild.`)
    .with('not-leader', () => "You don't lead this guild, and only its leader can do that.")
    .with('leads', () => 'You lead the guild. Hand over the lead before you leave.')
    .with('gone', () => `${name} no longer invites you.`)
    .with('full', () => `${name} is full. You can accept once a member leaves.`)
    .with(
      'unknown',
      () =>
        'No answer came, so this may have gone through. Look at the guild below, and try again if it has not.',
    )
    .exhaustive();
}

function formatDone(ask: GuildAsk): string {
  const name = ask.name;

  return match(ask.kind)
    .with('create', () => `You made ${name}, and you lead it.`)
    .with('invite', () => `You invited ${name}. The invitation waits on their Guild screen.`)
    .with('accept', () => `You joined ${name}.`)
    .with('decline', () => `You declined the invitation to ${name}.`)
    .with('hand-over', () => `${name} leads the guild now.`)
    .with('leave', () => `You left ${name}.`)
    .with('disband', () => `You disbanded ${name}.`)
    .exhaustive();
}
