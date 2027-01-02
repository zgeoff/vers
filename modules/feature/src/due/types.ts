// reads the row again, and does nothing when it is gone
export type DueHandler = (owner: string, id: string) => Promise<void>;
