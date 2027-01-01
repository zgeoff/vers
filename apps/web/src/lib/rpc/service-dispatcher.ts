import { Agent } from 'undici';

// a Bun server closes a socket once it has idled between 8 and 12s, since its idle timeout of 10s is
// checked every 4s, and a call written onto a socket the server is closing fails without a reply
export const SERVICE_AGENT_OPTIONS = {
  keepAliveMaxTimeout: 4000,
  keepAliveTimeout: 4000,
} as const satisfies Agent.Options;

export const serviceDispatcher = new Agent(SERVICE_AGENT_OPTIONS);
