// What both ends of a link need of a port, so a program's lines can stand in for a MessagePort. A
// link that ends sends one close event.
export type LinkPort = Pick<MessagePort, 'addEventListener' | 'postMessage'>;

// the browser's locks, which every page and worker of one site share
export interface Locks {
  readonly request: (name: string, run: () => Promise<void>) => Promise<unknown>;
}
