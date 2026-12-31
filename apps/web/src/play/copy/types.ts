// one build of the game's page: its files with hashed names, and the page that names them
export interface PlayBuild {
  readonly id: string;
  readonly pageHash: string;
  readonly files: ReadonlyArray<string>;
}

// What a page asks a service worker. Each question has a yes or a no for an answer. It asks whether
// the worker's set holds a file, which tells whether the set is of the page's own build. It also asks
// the worker to take over from the older one now, which it refuses while another page is open.
export type CopyQuestion =
  | { readonly kind: 'has-file'; readonly path: string }
  | { readonly kind: 'take-over' };

// the part of a service worker that a page uses
export interface CopyWorker extends Pick<EventTarget, 'addEventListener'> {
  readonly postMessage: (question: CopyQuestion, ports: Array<MessagePort>) => void;
}
