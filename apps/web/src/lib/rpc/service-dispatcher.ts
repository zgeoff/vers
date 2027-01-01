import { Agent } from 'undici';

// a Bun server closes a socket once it has idled between 8 and 12s, since its idle timeout of 10s is
// checked every 4s, and a call written onto a socket the server is closing fails without a reply
export const SERVICE_SOCKET_KEEP_ALIVE_MS = 4000;

export const serviceDispatcher = new Agent({
  keepAliveMaxTimeout: SERVICE_SOCKET_KEEP_ALIVE_MS,
  keepAliveTimeout: SERVICE_SOCKET_KEEP_ALIVE_MS,
});
