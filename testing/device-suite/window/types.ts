export interface WindowParts {
  // the window's own program
  readonly app: string;
  readonly env: Readonly<Record<string, string | undefined>>;
}

// An open window of the app, and what a system's own tools do in it. Each element goes by its XPath.
export interface WindowDriver {
  readonly readText: () => Promise<string>;
  readonly countElements: (path: string) => Promise<number>;

  // both throw while the element isn't there and still
  readonly click: (path: string) => Promise<unknown>;
  readonly type: (path: string, text: string) => Promise<unknown>;
  readonly readPicture: () => Promise<Uint8Array>;

  // as a person does
  readonly close: () => Promise<unknown>;

  // lets go of the window, which may have gone
  readonly stop: () => Promise<unknown>;
}
